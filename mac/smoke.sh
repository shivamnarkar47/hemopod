#!/bin/sh
# [INPUT]: depends on a finished .dmg; fake/engine.mjs; window.swift
# [OUTPUT]: provides exit 0 if the app in the image opens a window and stays alive; dist/smoke/*.png and logs
# [POS]: last check of .github/workflows/macos.yml. The fake engine stands in, so no real container is involved.
# [PROTOCOL]: Update this header on change, then check AGENTS.md
#
# Usage: mac/smoke.sh DMG
set -eu
dmg=$1
here=$(cd "$(dirname "$0")" && pwd)
root=$(dirname "$here")
out="$root/dist/smoke"
volume=$(mktemp -d)
rm -rf "$out"
mkdir -p "$out"

engine=
pid=
finish() {
    code=$?
    trap - EXIT
    [ -z "$pid" ] || kill "$pid" 2>/dev/null || true
    [ -z "$engine" ] || kill "$engine" 2>/dev/null || true
    sleep 1
    hdiutil detach "$volume" -force -quiet || true
    for log in "$out"/*.log; do echo "--- ${log##*/}"; cat "$log"; done
    exit "$code"
}
trap finish EXIT

# ----------------------------------------------------------------------------
# The image as a user gets it
# ----------------------------------------------------------------------------
hdiutil verify -quiet "$dmg"
hdiutil attach "$dmg" -nobrowse -readonly -mountpoint "$volume" -quiet
app="$volume/Hemopod.app"
[ "$(readlink "$volume/Applications")" = /Applications ]
codesign --verify --strict --verbose=2 "$app"

# ----------------------------------------------------------------------------
# Launch
# ----------------------------------------------------------------------------
node "$root/fake/engine.mjs" hemopod_smoke demo >"$out/engine.log" 2>&1 &
engine=$!
host=
for _ in 1 2 3 4 5 6 7 8 9 10; do
    host=$(sed -n 's/^DOCKER_HOST=\([^ ]*\).*/\1/p' "$out/engine.log")
    [ -z "$host" ] || break
    sleep 0.5
done
[ -n "$host" ] || { echo 'the fake engine did not start' >&2; exit 1; }

# `open` starts it as Finder does, through its Info.plist.
open -n --env "DOCKER_HOST=$host" --stdout "$out/app.log" --stderr "$out/app.log" "$app"
for _ in 1 2 3 4 5 6 7 8 9 10; do
    pid=$(pgrep -f 'Hemopod\.app/Contents/MacOS/Hemopod' | head -1 || true)
    [ -z "$pid" ] || break
    sleep 0.5
done
[ -n "$pid" ] || { echo 'the app did not start' >&2; exit 1; }
swift "$here/window.swift" "$pid"

# The splash takes 2.9 s, the first list and measurements some more.
for shot in 1 2; do
    sleep 5
    kill -0 "$pid" || { echo 'the app ended by itself' >&2; exit 1; }
    screencapture -x "$out/$shot.png" || echo 'no screenshot on this machine'
done
echo 'the app stayed alive'
