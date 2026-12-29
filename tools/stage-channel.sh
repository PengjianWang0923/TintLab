#!/usr/bin/env bash
# Construct the next update branch commit in an isolated index. No push.
# Its parent, when provided, must be the previous channel commit.
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
previous="$1"
root="$PWD/dist/updates"
test -f "$root/stable.json"
version="$(node -p 'require("./release.json").version')"
test -f "$root/v$version/shell.txt"
working="$(mktemp -d)"
trap 'rm -f "$working/index" "$working/index.lock" "$working/old.json"; rmdir "$working"' EXIT
export GIT_INDEX_FILE="$working/index"
export GIT_DIR="$(git rev-parse --absolute-git-dir)"
export GIT_WORK_TREE="$root"
parents=()
if [[ -n "$previous" ]]; then
  git show "$previous:stable.json" > "$working/old.json"
  node - "$working/old.json" "$root/stable.json" <<'JS'
const U=require('./src/update.js'),fs=require('node:fs');
const [old,latest]=process.argv.slice(2).map(p=>JSON.parse(fs.readFileSync(p,'utf8')));
U.entry(old,latest.repository);
U.entry(latest,latest.repository);
const order=U.compare(latest.version,old.version);
if(order<0||(!order&&JSON.stringify(old)!==JSON.stringify(latest)))throw Error('Cannot reuse or roll back a release version.');
JS
  git read-tree "$previous"
  parents=(-p "$previous")
else
  git read-tree --empty
fi
git -C "$root" -c core.autocrlf=false add -f -- "stable.json" "v$version/shell.txt" "v$version/"*.bin
tree="$(git write-tree)"
if [[ -n "$previous" ]] && [[ "$tree" == "$(git rev-parse "$previous^{tree}")" ]]; then
  echo "$previous"
else
  git -c user.name="github-actions[bot]" -c user.email="41898282+github-actions[bot]@users.noreply.github.com" commit-tree "$tree" "${parents[@]}" -m "Publish TintLab v$version update files"
fi
