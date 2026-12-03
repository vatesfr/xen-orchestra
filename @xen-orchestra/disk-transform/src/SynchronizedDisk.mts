import { DiskPassthrough } from './DiskPassthrough.mjs'
import { Synchronized } from '@vates/generator-toolbox'
import { Disk, DiskBlock } from './Disk.mjs'

class ForkedDisk extends DiskPassthrough {
  #closed = false
  #generator: AsyncGenerator<DiskBlock, any, any>
  #generatedDiskBlocks = 0
  constructor(source: Disk, generator: AsyncGenerator<DiskBlock, any, any>) {
    super(source)
    this.#generator = generator
  }
  async openSource(): Promise<Disk> {
    throw new ErrorEvent(' No need to open forked disk ')
  }
  async init(): Promise<void> {
    await super.init()
    // the source is shared by all the forks: it must handle being initialized by each of them
    await this.source.init()
  }
  async *diskBlocks(): AsyncGenerator<DiskBlock> {
    try {
      while (true) {
        this.#throwIfClosed()
        const { done, value: block } = await this.#generator.next()
        if (done) {
          // a fork closed during its read ends like a complete disk
          this.#throwIfClosed()
          break
        }
        this.#generatedDiskBlocks++
        yield block
      }
    } finally {
      await this.progressHandler?.done()
      await this.close()
    }
  }
  getNbGeneratedBlock(): number {
    return this.#generatedDiskBlocks
  }
  #throwIfClosed(): void {
    if (this.#closed) {
      throw new Error(`Can't read the blocks of a closed forked disk`)
    }
  }
  /**
   * Does not close the source, which is shared with the other forks: it is closed by Synchronized when the last fork
   * is removed.
   */
  async close(): Promise<void> {
    if (this.#closed) {
      return
    }
    this.#closed = true
    // the other forks are waiting for this one at each block, even if it has not been consumed at all
    await this.#generator.return(undefined)
  }
}

/**
 * Blocks of a disk, read only when they are first requested, that closes the disk when it is terminated even if it has
 * not been started.
 *
 * Terminating a generator that has not been started does not run its `finally`, so Disk.diskBlocks would not close
 * the disk if all the forks are removed before reading anything.
 */
class LazyDiskBlocks implements AsyncGenerator<DiskBlock, any, any> {
  #disk: Disk
  #generator: AsyncGenerator<DiskBlock> | undefined
  #terminated = false

  constructor(disk: Disk) {
    this.#disk = disk
  }

  async next(): Promise<IteratorResult<DiskBlock>> {
    if (this.#terminated) {
      return { done: true, value: undefined }
    }
    this.#generator ??= this.#disk.diskBlocks()
    return this.#generator.next()
  }

  async return(value?: any): Promise<IteratorResult<DiskBlock>> {
    if (this.#terminated) {
      return { done: true, value }
    }
    this.#terminated = true
    if (this.#generator !== undefined) {
      // its finally closes the disk
      return this.#generator.return(value)
    }
    await this.#disk.close()
    return { done: true, value }
  }

  async throw(error: Error): Promise<IteratorResult<DiskBlock>> {
    if (this.#terminated) {
      // like a generator that has already been terminated
      throw error
    }
    this.#terminated = true
    if (this.#generator !== undefined) {
      // its finally closes the disk
      return this.#generator.throw(error)
    }
    await this.#disk.close()
    throw error
  }

  [Symbol.asyncIterator](): AsyncGenerator<DiskBlock, any, any> {
    return this
  }
}

export class SynchronizedDisk {
  #synchronized: Synchronized<DiskBlock, any, any> | undefined
  #source: Disk

  constructor(source: Disk) {
    this.#source = source
  }

  fork(uid: string): ForkedDisk {
    if (this.#synchronized === undefined) {
      this.#synchronized = new Synchronized(new LazyDiskBlocks(this.#source))
    }
    return new ForkedDisk(this.#source, this.#synchronized.fork(uid) as AsyncGenerator<DiskBlock, any, any>)
  }
  close() {
    return this.#source.close()
  }
}
