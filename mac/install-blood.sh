#!/bin/sh
# [INPUT]: depends on curl, shasum, tar; the Blood release on GitHub
# [OUTPUT]: provides ~/.blood/bin/blood, version 0.0.22
# [POS]: run by .github/workflows/macos.yml. DIR keeps the downloads between runs; they are verified every time.
# [PROTOCOL]: Update this header on change, then check AGENTS.md
#
# Usage: mac/install-blood.sh DIR
set -eu
version=0.0.22
# Also pinned here, so that a changed release cannot bring its own matching checksum file.
digest=c25990eff1787df0a1be04a66173f5f46c32d0c9c90766ec3b28a70d6f17d5c4

archive="blood-$version-macos-arm64.tar.gz"
from="https://github.com/anomalyco/blood/releases/download/v$version"
mkdir -p "$1"
cd "$1"
for file in SHA256SUMS.txt "$archive"; do
    [ -f "$file" ] || {
        curl --proto '=https' --tlsv1.2 -fsSL --retry 3 --max-time 600 -o "$file.part" "$from/$file"
        mv "$file.part" "$file"
    }
done
grep -Fx "$digest  $archive" SHA256SUMS.txt | shasum -a 256 -c -

into="$HOME/.blood/toolchains/v$version"
if [ -e "$into" ]; then
    echo "$into is already there"
else
    mkdir -p "$into"
    tar -xzf "$archive" -C "$into"
fi
mkdir -p "$HOME/.blood/bin"
ln -sfn "toolchains/v$version" "$HOME/.blood/default"
ln -sfn ../default/blood "$HOME/.blood/bin/blood"
"$HOME/.blood/bin/blood" --version
