// From the QCOW2 spec, not from the util: a wrong magic number in the util then fails its tests
const QCOW2_MAGIC = 0x514649fb

/**
 * A `.qcow2` file made of the first bytes of a QCOW2 header, 32 by default, starting with the QCOW2 magic number.
 * `withMagic: false` leaves the magic number out, as at the start of a non-QCOW2 file.
 */
export function createQcow2File({ withMagic = true, size = 32 } = {}) {
  const header = new Uint8Array(size)

  if (withMagic) {
    new DataView(header.buffer).setUint32(0, QCOW2_MAGIC)
  }

  return new File([header], 'disk.qcow2')
}
