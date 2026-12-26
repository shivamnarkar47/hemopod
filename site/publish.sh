#!/bin/sh
# [INPUT]: depends on git; DIR, a finished website; URL, the repository; VERSION, which the website describes
# [OUTPUT]: provides DIR as the content of the branch gh-pages, which GitHub Pages serves
# [POS]: run by .github/workflows/windows.yml. It adds a commit, and none when nothing changed.
# [PROTOCOL]: Update this header on change, then check AGENTS.md
#
# Usage: site/publish.sh DIR URL VERSION
set -eu
site=$(cd "$1" && pwd)
for file in index.html site.css site.js whale.wasm; do
    [ -s "$site/$file" ] || { echo "$site/$file is missing" >&2; exit 1; }
done
grep -qF "version $3," "$site/index.html" || { echo "the page does not describe version $3" >&2; exit 1; }

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
git clone -q --depth 1 --single-branch --branch gh-pages "$2" "$work/pages"
cd "$work/pages"
git rm -rq .
cp -R "$site/." .
# Pages would otherwise run the files through Jekyll.
touch .nojekyll
git add -A
if git diff --cached --quiet; then
    echo 'the website is up to date'
    exit 0
fi
git -c user.name='github-actions[bot]' -c user.email='41898282+github-actions[bot]@users.noreply.github.com' \
    commit -q -m "Publish the website of $3"
git push -q origin gh-pages
echo "published the website of $3"
