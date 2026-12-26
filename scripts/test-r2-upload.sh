#!/usr/bin/env bash
set -euo pipefail
project=$(cd "$(dirname "$0")/.." && pwd)
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
cat > "$tmp/aws" <<'AWS'
#!/usr/bin/env bash
printf '%s\n' "$*" >> "$R2_TEST_CALLS"
if [[ $* == *'/repo-sync/Owner/Test/files'* ]]; then
  [[ ${R2_TEST_FAIL_SYNC:-0} == 0 ]] || exit 42
  [[ -d $3 && $3 != . ]]
  printf '%s\n' "$3" > "$R2_TEST_STAGE"
  cp -- "$3/package.json" "$R2_TEST_UPLOADED"
  [[ ! -e $3/local-only.txt && ! -e $3/staged.txt && ! -e $3/deleted.txt && ! -e $3/.git ]]
fi
if [[ $* == *'/_manifest.json'* ]]; then cp "$3" "$R2_TEST_MANIFEST"; fi
AWS
chmod +x "$tmp/aws"
export PATH="$tmp:$PATH" R2_TEST_CALLS="$tmp/calls" R2_TEST_MANIFEST="$tmp/manifest.json"
export R2_TEST_STAGE="$tmp/stage" R2_TEST_UPLOADED="$tmp/uploaded"
export R2_ACCOUNT_ID=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa R2_BUCKET=test-sandbox GITHUB_REPOSITORY=Owner/Test
export AWS_ACCESS_KEY_ID=fixture AWS_SECRET_ACCESS_KEY=fixture
mkdir "$tmp/repo"
cd "$tmp/repo"
git init --quiet
printf 'committed bytes\n' > package.json
printf 'old deleted bytes\n' > deleted.txt
printf 'local-only.txt\n' > .gitignore
mkdir -p public/jornal jornal
printf 'fixture\n' > jornal/data.txt
printf 'fixture\n' > public/jornal/edition.txt
git add .
git -c user.name=Fixture -c user.email=fixture@example.invalid -c commit.gpgsign=false commit --quiet -m initial
git rm -q deleted.txt
git -c user.name=Fixture -c user.email=fixture@example.invalid -c commit.gpgsign=false commit --quiet -m snapshot
printf 'modified working copy\n' > package.json
printf 'staged but uncommitted\n' > staged.txt
git add staged.txt
printf 'ignored working copy\n' > local-only.txt
if R2_BUCKET='' bash "$project/scripts/upload-r2.sh" repo > "$tmp/error" 2>&1; then echo 'Missing bucket was not rejected.'; exit 1; fi
if R2_BUCKET='not/a/bucket' bash "$project/scripts/upload-r2.sh" repo > "$tmp/error" 2>&1; then echo 'Invalid bucket was not rejected.'; exit 1; fi
R2_DRY_RUN=true bash "$project/scripts/upload-r2.sh" repo
[[ $(wc -l < "$R2_TEST_CALLS") -eq 1 ]]
grep -q 's3://test-sandbox/repo-sync/Owner/Test/files.*--dryrun' "$R2_TEST_CALLS"
[[ ! -e "$R2_TEST_MANIFEST" ]]
R2_DRY_RUN=false bash "$project/scripts/upload-r2.sh" repo
grep -q 's3://test-sandbox/repo-sync/Owner/Test/_manifest.json' "$R2_TEST_CALLS"
python3 - "$R2_TEST_MANIFEST" <<'PY'
import json, subprocess, sys
with open(sys.argv[1], encoding='utf-8') as f:
    doc = json.load(f)
assert doc['commit'] == subprocess.check_output(['git', 'rev-parse', 'HEAD'], text=True).strip()
assert doc['files']['package.json'] == subprocess.check_output(['git', 'rev-parse', 'HEAD:package.json'], text=True).strip()
assert doc['synced_at'] and doc['pending'] is False
assert all(name not in doc['files'] for name in ('local-only.txt', 'deleted.txt', 'staged.txt'))
PY
grep -qx 'committed bytes' "$R2_TEST_UPLOADED"
[[ ! -e $(cat "$R2_TEST_STAGE") ]]
rm -- "$R2_TEST_MANIFEST"
if R2_TEST_FAIL_SYNC=1 R2_DRY_RUN=false bash "$project/scripts/upload-r2.sh" repo; then
  echo 'Sync failure was not propagated.'; exit 1
fi
[[ ! -e $R2_TEST_MANIFEST ]]
# Export attributes must not silently omit or modify data promised by the manifest.
printf 'package.json export-ignore\n' > .gitattributes
git reset --quiet HEAD -- staged.txt
git add .gitattributes
git -c user.name=Fixture -c user.email=fixture@example.invalid -c commit.gpgsign=false commit --quiet -m export-ignore
before=$(wc -l < "$R2_TEST_CALLS")
if R2_DRY_RUN=false bash "$project/scripts/upload-r2.sh" repo > "$tmp/export-error" 2>&1; then
  echo 'Archive/manifest mismatch was not rejected.'; exit 1
fi
grep -q 'nothing uploaded' "$tmp/export-error"
[[ $(wc -l < "$R2_TEST_CALLS") -eq $before ]]
R2_DRY_RUN=true bash "$project/scripts/upload-r2.sh" snapshot
R2_DRY_RUN=true bash "$project/scripts/upload-r2.sh" edition
grep -q 's3://test-sandbox/jornal/Owner/Test/issues/.*--dryrun' "$R2_TEST_CALLS"
grep -q 's3://test-sandbox/jornal/Owner/Test/data/.*--dryrun' "$R2_TEST_CALLS"
if grep -q -- '--delete' "$R2_TEST_CALLS"; then echo 'Destructive argument present.'; exit 1; fi
printf '%s\n' 'R2 validation passed with simulated AWS: credentials, namespace, dry run and manifest. No network or remote writes.'
