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
    # Use the same immutable Git revision for upload and manifest. Worktree
    # files may include local changes or generated output that is not in Git.
    commit=$(git rev-parse --verify 'HEAD^{commit}')
    work=$(mktemp -d)
    trap 'rm -rf -- "$work"' EXIT
    mkdir "$work/files"
    # Leave archive extraction times current, matching a fresh GitHub checkout
    # for the AWS CLI's existing size/mtime comparison.
    git archive --format=tar "$commit" | tar -xm -C "$work/files"
    python3 "$(dirname "$0")/r2-manifest.py" "$commit" "$work/files" "$work/manifest.json"
    aws s3 sync "$work/files/" "$base/files" --no-follow-symlinks "${aws_endpoint[@]}"
    if [[ ${R2_DRY_RUN:-false} != true ]]; then
      python3 - "$work/manifest.json" <<'PYTIME'
from datetime import datetime, timezone
import json
from pathlib import Path
import sys
path = Path(sys.argv[1])
manifest = json.loads(path.read_text(encoding='utf-8'))
manifest['synced_at'] = datetime.now(timezone.utc).isoformat()
path.write_text(json.dumps(manifest), encoding='utf-8')
PYTIME
      aws s3 cp "$work/manifest.json" "$base/_manifest.json" --content-type application/json "${aws_endpoint[@]}"
    fi
    ;;
  snapshot|edition)
    base="s3://${R2_BUCKET}/jornal/${GITHUB_REPOSITORY}"
    if [[ $mode == edition ]]; then aws s3 cp public/jornal/ "$base/issues/" --recursive --no-follow-symlinks "${aws_endpoint[@]}"; fi
    aws s3 sync jornal/ "$base/data/" --exclude 'out/*' --no-follow-symlinks "${aws_endpoint[@]}"
    ;;
  *) echo 'Unsupported destination mode.' >&2; exit 2;;
esac
