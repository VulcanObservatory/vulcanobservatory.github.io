#!/usr/bin/env bash
# Commit only the collector's declared files; publish only when the repository write gate is enabled.
set -euo pipefail
message=$1
shift
if (( $# == 0 )); then echo 'No declared collection paths.' >&2; exit 2; fi
git config user.name 'github-actions[bot]'
git config user.email '41898282+github-actions[bot]@users.noreply.github.com'
collection_base=$(git rev-parse HEAD)
git add -- "$@"
if git diff --cached --quiet; then echo 'No collection changes.'; exit 0; fi
git -c commit.gpgsign=false commit --quiet -m "$message"
if [[ ${VULCAN_COLLECTOR_WRITES:-} != enabled ]]; then
  echo 'Validation completed, collection commit kept on the runner only.'
  exit 0
fi
: "${GITHUB_REF_NAME:?Branch name required for publication}"
for attempt in 1 2 3 4 5; do
  git fetch --quiet origin "refs/heads/$GITHUB_REF_NAME"
  if [[ ${VULCAN_REJECT_STALE_COLLECTION:-} == enabled ]]; then
    if ! git merge-base --is-ancestor "$collection_base" FETCH_HEAD ||
       ! git diff --quiet "$collection_base" FETCH_HEAD -- "$@"; then
      echo 'Collection output changed upstream since checkout; refusing to replay a stale snapshot.' >&2
      exit 1
    fi
  fi
  if ! GIT_EDITOR=true git rebase -X theirs FETCH_HEAD; then
    git rebase --abort
    echo 'Collection commit could not be replayed cleanly.' >&2
    exit 1
  fi
  if git push origin "HEAD:refs/heads/$GITHUB_REF_NAME"; then
    # GITHUB_TOKEN pushes do not emit a new Pages workflow run. Dispatch only
    # after a confirmed main update, using the repository token where supplied.
    if [[ $GITHUB_REF_NAME == main && -n ${VULCAN_PAGES_DISPATCH_TOKEN:-} ]]; then
      : "${GITHUB_REPOSITORY:?Repository name required for Pages dispatch}"
      GH_TOKEN="$VULCAN_PAGES_DISPATCH_TOKEN" gh api --method POST \
        "repos/$GITHUB_REPOSITORY/dispatches" -f event_type=vulcan-public-data-updated
    fi
    exit 0
  fi
  if (( attempt < 5 )); then sleep "$((attempt * 5))"; fi
done
echo 'Collection push did not complete after five attempts.' >&2
exit 1
