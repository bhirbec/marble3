#!/bin/bash
# Puts the pinned Bullet source tree in third_party/bullet3 (src/ only), where the cgo bridge
# compiles it from. The commit is the one bullet-ts 0.2.1, the browser's physics, was built from.
set -euo pipefail

COMMIT=2c204c49e56ed15ec5fcfa71d199ab6d6570b3f5 # tag 3.25
SHA256=f7c486f10b9f645d0577249d02855e076e8368babaa3d31ced6095e7162baee9

here="$(cd "$(dirname "$0")" && pwd)"
dest="$here/third_party/bullet3"
if [ "$(cat "$dest/COMMIT" 2>/dev/null)" = "$COMMIT" ]; then exit 0; fi

cache="${XDG_CACHE_HOME:-$HOME/.cache}/marble3-room"
tarball="$cache/bullet3-$COMMIT.tar.gz"
mkdir -p "$cache"
sum() { shasum -a 256 "$1" 2>/dev/null || sha256sum "$1"; }
if ! sum "$tarball" 2>/dev/null | grep -q "^$SHA256 "; then
  curl -fsSL -o "$tarball" "https://github.com/bulletphysics/bullet3/archive/$COMMIT.tar.gz"
  sum "$tarball" | grep -q "^$SHA256 " || { echo "bullet3 tarball: checksum mismatch" >&2; exit 1; }
fi

rm -rf "$dest"
mkdir -p "$dest"
tar -xzf "$tarball" -C "$dest" --strip-components=1 \
  "bullet3-$COMMIT/src" "bullet3-$COMMIT/LICENSE.txt" "bullet3-$COMMIT/VERSION"
echo "$COMMIT" > "$dest/COMMIT"
echo "Bullet $(cat "$dest/VERSION") ($COMMIT) → $dest"
