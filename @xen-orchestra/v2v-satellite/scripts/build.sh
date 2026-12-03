#!/bin/sh
# Build, check and version the satellite image. Run as root, from any folder: it works in the package folder.
# Usage: scripts/build.sh
# Produces dist/vates-v2v-satellite-<YYYYMMDDTHHMMSSZ>-<commit>.vmdk, its extent (-flat.vmdk) and
# their .sha256.
set -eu

cd "$(dirname "$0")/.."

# root does not own the checkout: let git read it anyway
# '*' and not "$PWD": the checkout is the root of the monorepo, not this package folder
git() { command git -c safe.directory='*' "$@"; }

version="$(date -u +%Y%m%dT%H%M%SZ)-$(git rev-parse --short=8 HEAD)"
# only this package: a change elsewhere in the monorepo does not end up in the image
[ -z "$(git status --porcelain --untracked-files=no -- .)" ] || version="$version-dirty"

lb config
lb build
scripts/check-image.sh live-image-amd64.hybrid.iso

name="vates-v2v-satellite-$version"
mkdir -p dist
# an hybrid ISO is also the content of a bootable disk: it is the extent as it is
mv live-image-amd64.hybrid.iso "dist/$name-flat.vmdk"

# VMware: the descriptor of a preallocated disk of ESXi, which only names its extent. A hosted
# format (sparse, stream optimized) would have to be converted on the host before a VM can use it
sectors=$(($(stat -c %s "dist/$name-flat.vmdk") / 512))
cat > "dist/$name.vmdk" << EOF
# Disk DescriptorFile
version=1
CID=fffffffe
parentCID=ffffffff
createType="vmfs"

# Extent description
RW $sectors VMFS "$name-flat.vmdk"

# The Disk Data Base
#DDB

ddb.adapterType = "lsilogic"
ddb.geometry.cylinders = "$((sectors / (255 * 63)))"
ddb.geometry.heads = "255"
ddb.geometry.sectors = "63"
ddb.virtualHWVersion = "4"
EOF

(cd dist && sha256sum "$name.vmdk" "$name-flat.vmdk" > "$name.sha256")
echo "build: dist/$name.vmdk"
