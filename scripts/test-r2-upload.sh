#!/usr/bin/env bash
set -euo pipefail
project=$(cd "$(dirname "$0")/.." && pwd)
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
cat > "$tmp/aws" <<'AWS'
#!/usr/bin/env bash
printf '%s\n' "$*" >> "$R2_TEST_CALLS"
if [[ $* == *'/_manifest.json'* ]]; then cp "$3" "$R2_TEST_MANIFEST"; fi
AWS
chmod +x "$tmp/aws"
export PATH="$tmp:$PATH" R2_TEST_CALLS="$tmp/calls" R2_TEST_MANIFEST="$tmp/manifest.json"
export R2_ACCOUNT_ID=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa R2_BUCKET=test-sandbox GITHUB_REPOSITORY=Owner/Test
export AWS_ACCESS_KEY_ID=fixture AWS_SECRET_ACCESS_KEY=fixture
cd "$project"
if R2_BUCKET='' bash scripts/upload-r2.sh repo > "$tmp/error" 2>&1; then echo 'Missing bucket was not rejected.'; exit 1; fi
if R2_BUCKET='not/a/bucket' bash scripts/upload-r2.sh repo > "$tmp/error" 2>&1; then echo 'Invalid bucket was not rejected.'; exit 1; fi
R2_DRY_RUN=true bash scripts/upload-r2.sh repo
[[ $(wc -l < "$R2_TEST_CALLS") -eq 1 ]]
grep -q 's3://test-sandbox/repo-sync/Owner/Test/files.*--dryrun' "$R2_TEST_CALLS"
[[ ! -e "$R2_TEST_MANIFEST" ]]
R2_DRY_RUN=false bash scripts/upload-r2.sh repo
grep -q 's3://test-sandbox/repo-sync/Owner/Test/_manifest.json' "$R2_TEST_CALLS"
python3 - "$R2_TEST_MANIFEST" <<'PY'
import json, subprocess, sys
with open(sys.argv[1], encoding='utf-8') as f:
    doc = json.load(f)
assert doc['commit'] == subprocess.check_output(['git', 'rev-parse', 'HEAD'], text=True).strip()
assert 'package.json' in doc['files']
PY
R2_DRY_RUN=true bash scripts/upload-r2.sh snapshot
R2_DRY_RUN=true bash scripts/upload-r2.sh edition
grep -q 's3://test-sandbox/jornal/Owner/Test/issues/.*--dryrun' "$R2_TEST_CALLS"
grep -q 's3://test-sandbox/jornal/Owner/Test/data/.*--dryrun' "$R2_TEST_CALLS"
if grep -q -- '--delete' "$R2_TEST_CALLS"; then echo 'Destructive argument present.'; exit 1; fi
printf '%s\n' 'R2 validation passed with simulated AWS: credentials, namespace, dry run and manifest. No network or remote writes.'
