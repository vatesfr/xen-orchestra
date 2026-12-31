import type { Readable } from 'node:stream'
import type { Disk } from '@xen-orchestra/disk-transform'

export type VhdStream = Readable & { length: number }

export type VhdStreamTarget = {
  uuid?: Buffer
  parentUuid?: Buffer
  parentPath?: string
}

export class DiskConsumerVhdStream {
  /** @param source its blocks must be 2 MiB long, see `DiskLargerBlock` and `DiskSmallerBlock` */
  constructor(source: Disk, target?: VhdStreamTarget)

  get source(): Disk

  /** Can be used in a browser, if a global `Buffer` is available */
  generate(signal?: AbortSignal): Promise<{ length: number; chunks: AsyncGenerator<Buffer, void, unknown> }>

  /** Only available in Node */
  toStream(signal?: AbortSignal): Promise<VhdStream>
}
