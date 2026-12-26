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

# With the snapshot guard, concurrent changes to other paths still compose.
git clone -qb main "$REMOTE_REPO" "$scratch/second"
git -C "$scratch/second" config user.name Test
git -C "$scratch/second" config user.email test@example.invalid
printf 'independent\n' > "$scratch/second/other.json"
git -C "$scratch/second" add other.json
git -C "$scratch/second" commit -qm independent
git -C "$scratch/second" push -q origin main
printf 'four\n' > test.json
VULCAN_REJECT_STALE_COLLECTION=enabled VULCAN_COLLECTOR_WRITES=enabled bash "$here/commit-collection.sh" publish test.json
[[ $(git --git-dir="$REMOTE_REPO" show refs/heads/main:test.json) == four ]]
[[ $(git --git-dir="$REMOTE_REPO" show refs/heads/main:other.json) == independent ]]

# A competing snapshot already published on the same path must win, even with rebase retries.
git -C "$scratch/second" pull -q --ff-only origin main
printf 'newer\n' > "$scratch/second/test.json"
git -C "$scratch/second" commit -qam newer
git -C "$scratch/second" push -q origin main
printf 'stale\n' > test.json
if VULCAN_REJECT_STALE_COLLECTION=enabled VULCAN_COLLECTOR_WRITES=enabled bash "$here/commit-collection.sh" stale test.json; then
  echo 'stale collection was unexpectedly published' >&2
  exit 1
fi
[[ $(git --git-dir="$REMOTE_REPO" show refs/heads/main:test.json) == newer ]]
[[ $(wc -l < "$DISPATCH_LOG") == 2 ]]
printf 'collection snapshot concurrency checks passed\n'
