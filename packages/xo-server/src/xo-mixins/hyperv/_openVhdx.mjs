import { createLogger } from '@xen-orchestra/log'
import { openVhdxDelta, toBlockSize, VhdxAccessor } from '@xen-orchestra/vhdx'

const { warn } = createLogger('xo:mixins:hyperv:vhdx')

/**
 * Opens the content of a VHDX file and of its parents as a disk with blocks of `blockSize` bytes: everything, or
 * only what the newest files of the chain hold.
 *
 * Nothing tells that Hyper-V is writing a file: only the files it no longer writes must be opened, i.e. every file
 * of a VM which is off, and every file but the attached one of a running VM.
 *
 * The caller closes the returned disk, which closes every file of the chain.
 *
 * @param {object} params
 * @param {object} params.handler - handler of `@xen-orchestra/fs` on the share
 * @param {string} params.path - path in the share of the last file to read
 * @param {number} params.blockSize
 * @param {number} [params.newerFileCount] - how many files, counted from the last one, a previous transfer has not
 *   read: only their blocks are listed, each with the content of the whole chain. A disk without any block when
 *   nothing has been written in these files
 * @returns {Promise<import('@xen-orchestra/disk-transform').RandomAccessDisk>}
 * @throws {import('@xen-orchestra/vhdx').VhdxError} `VHDX_BASE_NOT_FOUND` when the chain of the file has no file
 *   below its `newerFileCount` newest ones
 */
export async function openVhdx({ handler, path, blockSize, newerFileCount }) {
  const leaf = new VhdxAccessor(handler, path, { maxBlockSize: blockSize })
  try {
    await leaf.init()
    return newerFileCount === undefined
      ? toBlockSize(await leaf.openChain(), blockSize)
      : await openVhdxDelta(leaf, newerFileCount, blockSize)
  } catch (error) {
    // closes the parents it has opened too
    await leaf.close().catch(closeError => warn('failed to close a VHDX file', { error: closeError, path }))
    throw error
  }
}
