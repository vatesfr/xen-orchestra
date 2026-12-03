#!/bin/sh
# Sanity checks on a built image: boot timeout, and what XO relies on in the live system.
# Usage: scripts/check-image.sh path/to/image.iso
set -eu

image="$1"
fail() { echo "check-image: $*" >&2; exit 1; }
[ -s "$image" ] || fail "$image is missing or empty (did lb build fail?)"

# next to the image rather than in /tmp: the squashfs is several hundred MB and
# /tmp is often a small tmpfs in CI containers
work="$(mktemp -d "$(dirname "$image")/check-image.XXXXXX")"
# extracted files are read-only
trap 'chmod -R u+w "$work" 2>/dev/null; rm -rf "$work"' EXIT

if ! xorriso -osirrox on -indev "$image" \
	-extract /isolinux "$work/isolinux" \
	-extract /live/filesystem.squashfs "$work/fs.squashfs" > "$work/xorriso.log" 2>&1; then
	grep -v 'UPDATE' "$work/xorriso.log" | tail -n 20 >&2
	df -h "$work" >&2
	fail "cannot extract boot files from $image"
fi

# syslinux: "timeout 0" waits forever
grep -rhioE '^[[:space:]]*timeout[[:space:]]+[0-9]+' "$work/isolinux" > "$work/isolinux.timeouts" \
	|| fail "no timeout found in the isolinux configuration"
if grep -qiE 'timeout[[:space:]]+0$' "$work/isolinux.timeouts"; then
	fail "isolinux waits forever (timeout 0)"
fi

listing="$work/fs.list"
unsquashfs -l "$work/fs.squashfs" > "$listing"
for path in \
	usr/local/bin/xo-satellite \
	etc/ssh/sshd_config.d/xo-satellite.conf \
	etc/cloud/cloud.cfg.d/90-xo-satellite.cfg; do
	grep -q "/$path\$" "$listing" || fail "missing in the live system: /$path"
done
for tool in sshd nbdkit cloud-init vmware-rpctool; do
	grep -qE "/(usr/)?s?bin/$tool\$" "$listing" || fail "missing tool in the live system: $tool"
done
# a host key in the image would be the one of every satellite: cloud-init generates them at boot
! grep -q '/etc/ssh/ssh_host_' "$listing" || fail "SSH host keys in the live system"

echo "check-image: $image OK"
