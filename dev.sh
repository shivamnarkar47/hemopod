#!/bin/sh
# [INPUT]: depends on blood 0.0.22; node for e2e; Xcode Command Line Tools 16.3 or newer
# [OUTPUT]: provides the commands of dev.ps1 for macOS
# [POS]: entry of every macOS build, by hand and in .github/workflows/macos.yml
# [PROTOCOL]: Update this header on change, then check AGENTS.md
#
# Usage: ./dev.sh check | test | lint | e2e | build hemopod.main -o dist/hemopod | dmg
set -eu
cd "$(dirname "$0")"
PATH="$HOME/.blood/bin:$PATH"
mkdir -p dist

case "${1:-}" in
e2e)
    # Client checks against the fake engine: no real container is involved.
    blood build hemopod.probe.main -o dist/probe
    exec node fake/e2e.mjs "$PWD/dist/probe"
    ;;
dmg)
    # The image always holds a fresh build.
    blood build hemopod.main -o dist/hemopod
    exec mac/bundle.sh dist/hemopod
    ;;
*)
    exec blood "$@"
    ;;
esac
