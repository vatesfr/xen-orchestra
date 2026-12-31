import { type DiskBlock, type FileAccessor, RandomAccessDisk } from '@xen-orchestra/disk-transform'

/**
 * Reads a dynamic VHD file, whatever the order of its blocks in the file.
 *
 * Can be used in a browser, if a global `Buffer` is available.
 */
export class VhdDisk extends RandomAccessDisk {
  constructor(accessor: FileAccessor, path: string)

  /** Refuses the differencing VHD files, and closes the file on error */
  init(): Promise<void>
  close(): Promise<void>
  getVirtualSize(): number
  getBlockSize(): number
  isDifferencing(): boolean
  hasBlock(index: number): boolean
  getBlockIndexes(): number[]
  readBlock(index: number): Promise<DiskBlock>
}
