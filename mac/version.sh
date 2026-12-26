#!/bin/sh
# [INPUT]: depends on package.blood
# [OUTPUT]: provides the version of Hemopod on stdout
# [POS]: read by bundle.sh and by the tag check of .github/workflows/macos.yml
# [PROTOCOL]: Update this header on change, then check AGENTS.md
set -eu
version=$(sed -n 's/^    version: "\([0-9][0-9.]*\)".*/\1/p' "$(dirname "$0")/../package.blood")
[ -n "$version" ] || { echo 'package.blood has no version' >&2; exit 1; }
echo "$version"
