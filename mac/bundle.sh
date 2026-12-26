#!/bin/sh
# [INPUT]: depends on a built program; Info.plist; icon.swift; package.blood; LICENSE
# [OUTPUT]: provides dist/Hemopod.app, dist/Hemopod-VERSION-macos-arm64.dmg and its .sha256
# [POS]: run by `dev.sh dmg` after the build
# [PROTOCOL]: Update this header on change, then check AGENTS.md
#
# Usage: mac/bundle.sh PROGRAM
set -eu
program=$1
here=$(cd "$(dirname "$0")" && pwd)
root=$(dirname "$here")
version=$("$here/version.sh")
app="$root/dist/Hemopod.app"
dmg="Hemopod-$version-macos-arm64.dmg"
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

# ----------------------------------------------------------------------------
# Program: must run on a Mac that has nothing but the system
# ----------------------------------------------------------------------------
[ "$(lipo -archs "$program")" = arm64 ] || { echo "not an arm64 program: $program" >&2; exit 1; }
otool -L "$program"
foreign=$(otool -L "$program" | tail -n +2 | awk '{print $1}' | grep -Ev '^(/usr/lib/|/System/Library/)' || true)
[ -z "$foreign" ] || { echo "depends on files outside the system: $foreign" >&2; exit 1; }
minos=$(vtool -show-build "$program" | awk '$1 == "minos" {print $2}')
echo "needs macOS $minos"
[ "${minos%%.*}" -le 15 ] || { echo "needs a macOS newer than 15" >&2; exit 1; }

# ----------------------------------------------------------------------------
# Bundle
# ----------------------------------------------------------------------------
rm -rf "$app"
mkdir -p "$app/Contents/MacOS" "$app/Contents/Resources" "$work/Hemopod.iconset"
cp "$program" "$app/Contents/MacOS/Hemopod"
chmod 755 "$app/Contents/MacOS/Hemopod"
cp "$root/LICENSE" "$app/Contents/Resources/"
cp "$here/Info.plist" "$app/Contents/Info.plist"
plutil -replace CFBundleShortVersionString -string "$version" "$app/Contents/Info.plist"
plutil -replace CFBundleVersion -string "$version" "$app/Contents/Info.plist"
plutil -lint "$app/Contents/Info.plist"
swift "$here/icon.swift" "$root/icon" "$work/Hemopod.iconset"
iconutil -c icns "$work/Hemopod.iconset" -o "$app/Contents/Resources/Hemopod.icns"

# Ad-hoc: Apple silicon runs no unsigned program, and there is no Apple account to sign with.
codesign --force --sign - "$app"
codesign --verify --strict --verbose=2 "$app"

# ----------------------------------------------------------------------------
# Disk image
# ----------------------------------------------------------------------------
mkdir "$work/image"
ditto "$app" "$work/image/Hemopod.app"
ln -s /Applications "$work/image/Applications"
rm -f "$root/dist/$dmg" "$root/dist/$dmg.sha256"
# hdiutil fails now and then with "Resource busy" on hosted runners.
for try in 1 2 3; do
    hdiutil create -volname Hemopod -srcfolder "$work/image" -fs HFS+ -format UDZO -ov "$root/dist/$dmg" && break
    [ "$try" -lt 3 ] || exit 1
    sleep 3
done
cd "$root/dist"
shasum -a 256 "$dmg" >"$dmg.sha256"
cat "$dmg.sha256"
