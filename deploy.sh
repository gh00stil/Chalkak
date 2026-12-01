#!/usr/bin/env bash
# dist/ 를 gh-pages 브랜치로 올려요
set -euo pipefail
cd "$(dirname "$0")"
node build.js
work=$(mktemp -d)
git fetch --depth=1 origin gh-pages:refs/remotes/origin/gh-pages
git worktree add "$work" origin/gh-pages --detach
find "$work" -mindepth 1 -maxdepth 1 ! -name .git -exec rm -rf {} +
cp -r dist/. "$work/"
git -C "$work" add -A
if git -C "$work" diff --cached --quiet; then echo "바뀐 것 없음"; else
  git -C "$work" commit -m "앱 업데이트 ($(git rev-parse --short HEAD))"
  git -C "$work" push origin HEAD:gh-pages
fi
git worktree remove --force "$work"
