import type { FileAccessor } from '@xen-orchestra/disk-transform'
import { posix } from 'node:path'

import { VhdxDisk, type VhdxDiskOptions } from './VhdxDisk.mjs'
import { VhdxError } from './VhdxError.mjs'

/** what is used of a `FileAccessor` */
export type VhdxFileAccessor = Pick<FileAccessor, 'closeFile' | 'list' | 'openFile' | 'read'>

/**
 * A VHDX file read through a `FileAccessor`, its parents are read through the same accessor
 */
export class VhdxAccessor extends VhdxDisk {
  readonly #accessor: VhdxFileAccessor
  #descriptor: Promise<number> | undefined
  #closed = false

  constructor(accessor: VhdxFileAccessor, path: string, options?: VhdxDiskOptions) {
    super(path, options)
    this.#accessor = accessor
  }

  async #open(): Promise<number> {
    const { path } = this
    try {
      return await this.#accessor.openFile(path)
    } catch (error) {
      // the paths of a parent locator are Windows ones, which are case insensitive: the file system read by
      // the accessor may not be. Only the name of the file is looked for, not the directories
      const name = posix.basename(path).toLowerCase()
      const directory = posix.dirname(path)
      const entries = await this.#accessor.list(directory).catch(() => [])
      const match = entries.find(entry => entry.toLowerCase() === name)
      if (match === undefined) {
        throw new VhdxError('VHDX_OPEN_FAILED', `can't open ${path}`, { path }, error)
      }
      return this.#accessor.openFile(posix.join(directory, match))
    }
  }

  async readBuffer(offset: number, length: number): Promise<Buffer> {
    if (this.#closed) {
      throw new Error(`${this.path} is closed`)
    }
    this.#descriptor ??= this.#open()
    const descriptor = await this.#descriptor
    // no need to fill it with zeros: a read that does not fill it is an error
    const buffer = Buffer.allocUnsafe(length)
    const { bytesRead } = await this.#accessor.read(descriptor, buffer, offset)
    if (bytesRead !== length) {
      throw new VhdxError('VHDX_SHORT_READ', `${this.path}: got ${bytesRead} bytes instead of ${length} at ${offset}`, {
        path: this.path,
        offset,
        length,
      })
    }
    return buffer
  }

  /**
   * Only the `relative_path` of the parent locator is used, relatively to the directory of this file:
   * `absolute_win32_path` and `volume_path` are paths on the Hyper-V host, the accessor can't resolve them
   */
  instantiateParent(): VhdxAccessor {
    const relativePath = this.metadata.parentLocator?.relative_path
    if (relativePath === undefined) {
      throw new VhdxError('VHDX_PARENT_NOT_FOUND', `${this.path}: no relative_path in the parent locator`, {
        path: this.path,
        parentLocator: this.metadata.parentLocator,
      })
    }
    const parentPath = posix.join(posix.dirname(this.path), relativePath.replaceAll('\\', '/'))
    return new VhdxAccessor(this.#accessor, parentPath, { maxBlockSize: this.getBlockSize() })
  }

  async close(): Promise<void> {
    this.#closed = true
    const descriptor = this.#descriptor
    this.#descriptor = undefined
    try {
      // whoever asked for a read has the error of a failed open
      const openedDescriptor = await descriptor?.catch(() => undefined)
      if (openedDescriptor !== undefined) {
        await this.#accessor.closeFile(openedDescriptor)
      }
    } finally {
      await super.close()
    }
  }
}
