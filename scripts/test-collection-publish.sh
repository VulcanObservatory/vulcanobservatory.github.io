#!/usr/bin/env bash
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
scratch=$(mktemp -d)
trap 'rm -rf "$scratch"' EXIT
mkdir "$scratch/bin"
export DISPATCH_LOG="$scratch/dispatch" GITHUB_REPOSITORY=example/test
cat > "$scratch/bin/gh" <<'MOCK'
#!/usr/bin/env bash
set -euo pipefail
[[ -n $GH_TOKEN ]]
[[ $(git rev-parse HEAD) == $(git --git-dir="$REMOTE_REPO" rev-parse refs/heads/main) ]]
printf '%s\n' "$*" >> "$DISPATCH_LOG"
MOCK
chmod +x "$scratch/bin/gh"
export PATH="$scratch/bin:$PATH" REMOTE_REPO="$scratch/remote.git"
git init --quiet --bare "$REMOTE_REPO"
git init --quiet -b main "$scratch/source"
cd "$scratch/source"
git config user.name Test
git config user.email test@example.invalid
git remote add origin "$REMOTE_REPO"
printf 'one\n' > test.json
git add test.json; git commit -qm initial; git push -q origin main
export GITHUB_REF_NAME=main VULCAN_PAGES_DISPATCH_TOKEN=fixture
base=$(git rev-parse HEAD)
printf 'two\n' > test.json
VULCAN_COLLECTOR_WRITES=disabled bash "$here/commit-collection.sh" validation test.json
[[ ! -e $DISPATCH_LOG ]]
[[ $(git --git-dir="$REMOTE_REPO" rev-parse refs/heads/main) == "$base" ]]
git reset --hard "$base" > "$scratch/reset.log"
printf 'three\n' > test.json
VULCAN_COLLECTOR_WRITES=enabled bash "$here/commit-collection.sh" publish test.json
[[ $(cat "$DISPATCH_LOG") == 'api --method POST repos/example/test/dispatches -f event_type=vulcan-public-data-updated' ]]
VULCAN_COLLECTOR_WRITES=enabled bash "$here/commit-collection.sh" unchanged test.json
[[ $(wc -l < "$DISPATCH_LOG") == 1 ]]
printf 'collection dispatch checks passed\n'
