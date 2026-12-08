export const VHD_DISK_TYPE = {
  FIXED: 2,
  DYNAMIC: 3,
  DIFFERENCING: 4,
} as const

/**
 * A `.vhd` file starting with a 512-byte VHD footer (`conectix` cookie, disk type at byte 60), as a dynamic or
 * differencing VHD does. A fixed VHD has no footer at its start: build it with `createFile` instead.
 * `withCookie: false` leaves the cookie out, for a file that only looks like a footer.
 */
export function createVhdFile(diskType: number = VHD_DISK_TYPE.DYNAMIC, { withCookie = true } = {}) {
  const footer = new Uint8Array(512)

  if (withCookie) {
    footer.set(new TextEncoder().encode('conectix'))
  }

  new DataView(footer.buffer).setUint32(60, diskType)

  return new File([footer], 'disk.vhd')
}
