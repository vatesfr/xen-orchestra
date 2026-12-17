// A VDI records which VMware disk of the chain its content was imported from, so that a
// later pass can tell where to continue from:
//  - the delta transfer done after the source VM has been stopped
//  - a run resuming a migration interrupted by an error
//
// The vmdk CID must NOT be used for that: VMware creates a snapshot delta with
// `CID = parentCID`, and only rewrites it when the disk is closed after having been
// written to. Right after XO takes its own snapshot, the base disk and the active delta
// therefore advertise the same CID, and the delta wrongly looks already imported: the
// data written since the snapshot was silently left on the VMware side.
//
// The path of the disk is unique inside a chain, and stable for a given snapshot.
export const VDI_DISK_PATH_KEY = 'esxi_diskPath'

// The path is relative to the datastore: two disks of a VM can share it on different
// datastores, e.g. `vm/vm.vmdk` on `ds1` and on `ds2`, and only the datastore tells them apart.
// Its url is stored, not its name: renaming the datastore before a resume would unpair the VDI and
// start a full import next to it.
// The datastore only settles a path shared by several disks: a disk moved to another datastore on the
// VMware side between two passes keeps its path, and must still find its VDI
export const VDI_DATASTORE_KEY = 'esxi_datastoreUrl'

// only kept to resume a migration started by an XO that did not store the disk path yet
export const VDI_LEGACY_CID_KEY = 'esxi_uuid'

const IMPORT_MARK_KEYS = [VDI_DATASTORE_KEY, VDI_DISK_PATH_KEY, VDI_LEGACY_CID_KEY]

/**
 * The import marks of a VDI, as `other_config` entries to copy onto another VDI: a mark the VDI
 * does not carry is `null`, which removes it from the target.
 *
 * @param {Readonly<{ other_config: Record<string, string> }>} vdi
 * @returns {Record<string, string | null>}
 */
export function importMarksOf(vdi) {
  return Object.fromEntries(IMPORT_MARK_KEYS.map(key => [key, vdi.other_config[key] ?? null]))
}

// how the last transfer read the disk from the source, `vectura` or `satellite`: only there to tell
// afterwards, nothing in XO reads it. The QA suite checks it against the transport it asked for
export const VDI_TRANSPORT_KEY = 'esxi_transport'

/**
 * @param  {ReadonlyArray<{ other_config: Record<string, string> }>} existingVdis VDIs already attached to the target VM
 * @param  {Readonly<{ datastoreUrl?: string, diskPath: string, parentId: string, uid: string }>} vmdkDisk a disk of the VMware chain
 * @param  {ReadonlyArray<{ datastoreUrl?: string, diskPath: string }>} vmDisks the disks of every chain of the VMware VM
 * @returns {{ other_config: Record<string, string> } | undefined} the VDI holding this disk's content, if any
 */
export function diskIsAlreadyImported(existingVdis, vmdkDisk, vmDisks) {
  const { datastoreUrl, diskPath } = vmdkDisk
  const sameDatastore = existingVdis.find(
    vdi => vdi?.other_config?.[VDI_DISK_PATH_KEY] === diskPath && vdi.other_config[VDI_DATASTORE_KEY] === datastoreUrl
  )
  if (sameDatastore !== undefined) {
    return sameDatastore
  }

  return existingVdis.find(vdi => {
    const otherConfig = vdi?.other_config
    if (otherConfig === undefined) {
      return false
    }
    const importedDiskPath = otherConfig[VDI_DISK_PATH_KEY]
    if (importedDiskPath !== undefined) {
      if (importedDiskPath !== diskPath) {
        return false
      }
      // either imported by an XO that did not store the datastore, or from another datastore: the disk
      // has been moved, unless the VDI belongs to another disk of the VM, which still is where the VDI
      // was imported from
      const importedDatastore = otherConfig[VDI_DATASTORE_KEY]
      return (
        importedDatastore === undefined ||
        !vmDisks.some(
          disk => disk !== vmdkDisk && disk.diskPath === diskPath && disk.datastoreUrl === importedDatastore
        )
      )
    }
    const { uid } = vmdkDisk
    if (uid === undefined || uid === vmdkDisk.parentId) {
      // either the descriptor carries no CID, or this disk is a delta that has not been
      // closed yet and still carries the CID of its parent: in both cases the CID cannot
      // identify it. Reporting it as not imported is always the safe answer, it makes the
      // caller start from a shallower disk of the chain
      return false
    }
    return otherConfig[VDI_LEGACY_CID_KEY] === uid
  })
}

/**
 * Index, in the chain, of the deepest disk whose content has already been imported.
 *
 * @param  {ReadonlyArray<{ other_config: Record<string, string> }>} existingVdis VDIs already attached to the target VM
 * @param  {ReadonlyArray<{ datastoreUrl?: string, diskPath: string, parentId: string, uid: string }>} chainByNode base disk first, active disk last
 * @param  {ReadonlyArray<{ datastoreUrl?: string, diskPath: string }>} vmDisks the disks of every chain of the VMware VM
 * @returns {number} -1 when nothing of this chain has been imported yet
 */
export function findPreviouslyImportedIndex(existingVdis, chainByNode, vmDisks) {
  return chainByNode.findLastIndex(disk => diskIsAlreadyImported(existingVdis, disk, vmDisks) !== undefined)
}

/**
 * The XAPI `userdevice` of the disk at `position` in the VM: the third one is skipped, XO puts
 * the CD drive there.
 *
 * @param {number} position - index of the node in the chains of the VM
 * @returns {string}
 */
export function toUserdevice(position) {
  return String(position < 3 ? position : position + 1)
}

/**
 * The disks that cannot be imported into a VM resumed from a previous import: their position
 * is held by a VDI XO cannot tell the content of, e.g. one migrated to another SR, which
 * drops its import marks. Creating the VBD of a full import there would fail with
 * `DEVICE_ALREADY_EXISTS`, after the other disks have started transferring.
 *
 * A disk whose position is free is simply imported in full, as a disk the previous import
 * never reached.
 *
 * @param {ReadonlyArray<{ type: string, userdevice: string, VDI: string }>} vbds VBDs of the VM
 * @param {ReadonlyArray<{ $ref: string, other_config: Record<string, string> }>} vdis VDIs attached to the VM
 * @param {Record<string, ReadonlyArray<{ datastoreUrl?: string, diskPath: string, parentId: string, uid: string }>>} chainsByNodes what the pass imports, by node: a VDI marked with a disk outside of it is not resumed from, e.g. the active disk when the pass imports the cold chain
 * @param {ReadonlyArray<{ datastoreUrl?: string, diskPath: string }>} vmDisks the disks of every chain the pass imports, as `importDisksFromDatastore` gives them to `findPreviouslyImportedIndex`
 * @returns {Array<{ node: string, userdevice: string, vdiRef: string }>}
 */
export function findUnresumableDisks(vbds, vdis, chainsByNodes, vmDisks) {
  const unresumable = []
  Object.keys(chainsByNodes).forEach((node, position) => {
    const userdevice = toUserdevice(position)
    const vbd = vbds.find(vbd => vbd.type === 'Disk' && vbd.userdevice === userdevice)
    if (vbd === undefined) {
      return
    }
    // same test as importDiskChain(): a recognised VDI anywhere on the VM is what it resumes from
    if (findPreviouslyImportedIndex(vdis, chainsByNodes[node], vmDisks) === -1) {
      unresumable.push({ node, userdevice, vdiRef: vbd.VDI })
    }
  })
  return unresumable
}
