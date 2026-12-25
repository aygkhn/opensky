#!/usr/bin/env bash
# Merge a commit of the original project into the current branch, without its
# files for Mac and Windows. Prints current, merged or conflict.
#
# Each merge keeps a Linux-only copy of the original project in the history.
# The next merge compares the new copy with the last one, so nothing this fork
# removed can come back or cause a conflict.
set -euo pipefail
cd "$(dirname "$(readlink -f "$0")")/.."
upstream=$(git rev-parse --verify "$1^{commit}")
title="Linux-only copy of saadkamal/opensky"
if git merge-base --is-ancestor "$upstream" HEAD; then
  echo current
  exit
fi
last=$(git log -1 --format=%H --grep="^$title" HEAD)
[ -n "$last" ] || { echo "No earlier Linux-only copy found." >&2; exit 1; }
work=$(mktemp -d)
trap 'git worktree remove --force "$work/copy" 2>/dev/null || true; rm -rf "$work"' EXIT
git worktree add --quiet --detach "$work/copy" "$upstream" >&2
node scripts/linux-only.js "$work/copy"
# This fork has its own checks. A daily job also can't push changed workflows.
rm -rf "$work/copy/.github/workflows"
git -C "$work/copy" checkout --quiet "$last" -- .github/workflows
git -C "$work/copy" add --all
copy=$(git commit-tree "$(git -C "$work/copy" write-tree)" -p "$last" -p "$upstream" \
  -m "$title ${upstream:0:9}")
if git merge --quiet --no-edit -m "Merge saadkamal/opensky ${upstream:0:9}" "$copy" >&2; then
  echo merged
else
  git merge --abort
  echo conflict
fi
