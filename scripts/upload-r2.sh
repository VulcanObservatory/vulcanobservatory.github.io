#!/usr/bin/env bash
# Upload only to the current GitHub repository's namespace. No delete command is used.
set -euo pipefail
mode=${1:?Specify repo, snapshot, or edition}
for key in R2_ACCOUNT_ID R2_BUCKET AWS_ACCESS_KEY_ID AWS_SECRET_ACCESS_KEY GITHUB_REPOSITORY; do
  if [[ -z ${!key:-} ]]; then printf 'Required configuration is missing: %s\n' "$key" >&2; exit 2; fi
done
[[ $R2_ACCOUNT_ID =~ ^[[:xdigit:]]{32}$ ]] || { echo 'Invalid R2 account identifier.' >&2; exit 2; }
[[ $R2_BUCKET =~ ^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$ ]] || { echo 'Invalid R2 bucket name.' >&2; exit 2; }
[[ $GITHUB_REPOSITORY =~ ^[a-zA-Z0-9][a-zA-Z0-9-]*/[a-zA-Z0-9_][a-zA-Z0-9_.-]*$ ]] || { echo 'Invalid repository namespace.' >&2; exit 2; }
endpoint="https://${R2_ACCOUNT_ID}.r2.cloudflarestorage.com"
aws_endpoint=(--endpoint-url "$endpoint")
if [[ ${R2_DRY_RUN:-false} == true ]]; then aws_endpoint+=(--dryrun); else aws_endpoint+=(--only-show-errors); fi
case "$mode" in
  repo)
    base="s3://${R2_BUCKET}/repo-sync/${GITHUB_REPOSITORY}"
    aws s3 sync . "$base/files" --exclude '.git/*' --no-follow-symlinks "${aws_endpoint[@]}"
    if [[ ${R2_DRY_RUN:-false} != true ]]; then
      manifest=$(mktemp /tmp/vulcan-r2-manifest-XXXXXX.json)
      trap 'rm -f "$manifest"' EXIT
      python3 - "$manifest" <<'PY'
import json, os, subprocess, sys
from datetime import datetime, timezone
out = subprocess.check_output(['git', 'ls-tree', '-r', '-z', 'HEAD'])
files = {}
for record in out.split(b'\0'):
    if not record:
        continue
    meta, path = record.split(b'\t', 1)
    mode, kind, sha = meta.split()
    if kind == b'blob' and mode != b'120000':
        files[os.fsdecode(path)] = sha.decode('ascii')
sha = subprocess.check_output(['git', 'rev-parse', 'HEAD'], text=True).strip()
tree = subprocess.check_output(['git', 'rev-parse', 'HEAD^{tree}'], text=True).strip()
with open(sys.argv[1], 'w', encoding='utf-8') as f:
    json.dump({'tree': tree, 'commit': sha, 'files': files, 'pending': False, 'synced_at': datetime.now(timezone.utc).isoformat()}, f)
PY
      aws s3 cp "$manifest" "$base/_manifest.json" --content-type application/json "${aws_endpoint[@]}"
    fi
    ;;
  snapshot|edition)
    base="s3://${R2_BUCKET}/jornal/${GITHUB_REPOSITORY}"
    if [[ $mode == edition ]]; then aws s3 cp public/jornal/ "$base/issues/" --recursive --no-follow-symlinks "${aws_endpoint[@]}"; fi
    aws s3 sync jornal/ "$base/data/" --exclude 'out/*' --no-follow-symlinks "${aws_endpoint[@]}"
    ;;
  *) echo 'Unsupported destination mode.' >&2; exit 2;;
esac
