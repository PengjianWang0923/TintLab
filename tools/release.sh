#!/usr/bin/env bash
# Only run inside the main-branch GitHub release workflow.
set -euo pipefail
test "$GITHUB_ACTIONS" = true
test "$GITHUB_REF" = refs/heads/main
test "$(git rev-parse HEAD)" = "$GITHUB_SHA"
export GH_REPO="$GITHUB_REPOSITORY"
version="$(node -p 'require("./release.json").version')"
tag="v$version"
test "$(node -p 'require("./dist/updates/stable.json").repository')" = "$GH_REPO"
test "$(gh repo view --json visibility --jq .visibility)" = PUBLIC || {
  echo 'The update feed requires a public repository.' >&2; exit 1;
}
branch=refs/heads/tintlab-updates
previous="$(git ls-remote origin "$branch" | cut -f1)"
if [[ -n "$previous" ]]; then git fetch --no-tags origin "$branch"; fi
commit="$(bash tools/stage-channel.sh "$previous")"
(cd dist/package && sha256sum -c SHA256SUMS.txt && unzip -t "TintLab-Studio-$version.zip")
if gh release view "$tag" >/dev/null 2>&1; then
  # A re-run can repair an interrupted channel push. Never overwrite a release.
  test "$(gh release view "$tag" --json isDraft,isPrerelease --jq '.isDraft or .isPrerelease')" = false
  test "$(git ls-remote origin "refs/tags/$tag" | cut -f1)" = "$GITHUB_SHA"
  mkdir -p dist/existing
  gh release download "$tag" --dir dist/existing --pattern 'SHA256SUMS.txt'
  cmp dist/existing/SHA256SUMS.txt dist/package/SHA256SUMS.txt
else
  existing="$(git ls-remote origin "refs/tags/$tag" | cut -f1)"
  if [[ -n "$existing" ]] && [[ "$existing" != "$GITHUB_SHA" ]];then echo "Tag already belongs to another commit" >&2; exit 1;fi
  gh release create "$tag" --target "$GITHUB_SHA" --title "TintLab Studio $version" --notes-file dist/notes.md \
    "dist/package/TintLab-Studio-$version.zip" "dist/package/TintLab-Studio-$version.html" dist/package/SHA256SUMS.txt
fi
# Normal fast-forward push only. Concurrent, unrelated changes cannot be lost.
git push origin "$commit:$branch"
echo "Released https://github.com/$GH_REPO/releases/tag/$tag"
