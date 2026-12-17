import { Disk, DiskBlock, RandomAccessDisk } from './Disk.mjs'
import { DiskLifecycle } from './utils/DiskLifecycle.mjs'

/**
 * init and close can be called several times, even concurrently. A subclass overriding them must call super.init and
 * super.close, and handle being called several times by itself.
 */
export class DiskPassthrough extends Disk {
  #source: Disk | undefined
  #lifecycle = new DiskLifecycle()
  get source(): Disk {
    if (this.#source === undefined) {
      throw new Error(`Either transmit the source to the constructor or implement openSource and call init`)
    }
    return this.#source
  }
  get parent(): Disk | undefined {
    return this.#source?.parent
  }
  constructor(source: Disk | undefined = undefined) {
    super()
    this.#source = source
  }
  getVirtualSize(): number {
    return this.source.getVirtualSize()
  }
  getBlockSize(): number {
    return this.source.getBlockSize()
  }

  async openSource(): Promise<Disk> {
    throw new Error('open source should be implemented to handle complex open scenario')
  }
  init(): Promise<void> {
    return this.#lifecycle.init(async () => {
      // open only if nothing has been given to the constructor
      this.#source = this.#source ?? (await this.openSource())
    }, this.constructor.name)
  }
  isInitialized(): boolean {
    return this.#lifecycle.isInitialized()
  }

  instantiateParent(): Disk {
    return this.source.instantiateParent()
  }
  close(): Promise<void> {
    return this.#lifecycle.close(async () => {
      await this.#source?.close()
    })
  }
  isDifferencing(): boolean {
    return this.source.isDifferencing()
  }
  getBlockIndexes(): Array<number> {
    return this.source.getBlockIndexes()
  }
  getBlockIndexesCount(): number {
    return this.source.getBlockIndexesCount()
  }
  hasBlock(index: number): boolean {
    return this.source.hasBlock(index)
  }
  async buildDiskBlockGenerator(): Promise<AsyncGenerator<DiskBlock>> {
    return this.source.buildDiskBlockGenerator()
  }
}

/**
 * init and close can be called several times, even concurrently. A subclass overriding them must call super.init and
 * super.close, and handle being called several times by itself.
 */
export abstract class RandomDiskPassthrough extends RandomAccessDisk {
  #source: RandomAccessDisk | undefined
  #lifecycle = new DiskLifecycle()
  get source(): RandomAccessDisk {
    if (this.#source === undefined) {
      throw new Error(`Either transmit the source to the constructor or implement openSource and call init`)
    }
    return this.#source
  }

  get parent(): RandomAccessDisk | undefined {
    return this.#source?.parent as RandomAccessDisk
  }

  constructor(source: RandomAccessDisk | undefined) {
    super()
    this.#source = source
  }
  /**
   * return an empty block if asking for and block not included in this disk
   * @param index
   * @returns {Promise<DiskBlock>}
   */
  readBlock(index: number): Promise<DiskBlock> {
    return this.source.readBlock(index)
  }
  getVirtualSize(): number {
    return this.source.getVirtualSize()
  }
  getBlockSize(): number {
    return this.source.getBlockSize()
  }

  abstract openSource(): Promise<RandomAccessDisk>
  init(): Promise<void> {
    return this.#lifecycle.init(async () => {
      // open only if nothing has been given to the constructor
      this.#source = this.#source ?? (await this.openSource())
    }, this.constructor.name)
  }
  isInitialized(): boolean {
    return this.#lifecycle.isInitialized()
  }

  instantiateParent(): RandomAccessDisk {
    return this.source.instantiateParent()
  }

  close(): Promise<void> {
    return this.#lifecycle.close(async () => {
      // the source getter throws if there is no source, e.g. if it has not been opened
      await this.#source?.close()
    })
  }

  isDifferencing(): boolean {
    return this.source.isDifferencing()
  }
  getBlockIndexes(): Array<number> {
    return this.source.getBlockIndexes()
  }
  getBlockIndexesCount(): number {
    return this.source.getBlockIndexesCount()
  }
  hasBlock(index: number): boolean {
    return this.source.hasBlock(index)
  }
}
