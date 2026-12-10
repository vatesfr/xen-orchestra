import { afterEach, beforeEach, test } from 'node:test'
import assert from 'node:assert'
import { setTimeout } from 'node:timers/promises'
import { RandomAccessDisk } from './Disk.mjs'
import { DebugDisk } from './utils/DebugDisk.mjs'
import { DiskPassthrough, RandomDiskPassthrough } from './DiskPassthrough.mjs'
import { consume } from './utils/DebugConsumer.mjs'

test('Disk Passthrough', async t => {
  const blockSize = 1024
  const nbBlocks = 20
  let disk: DebugDisk
  beforeEach(async () => {
    disk = new DebugDisk({ nbBlocks, blockSize, fillRate: 100 })

    await disk.init()
  })
  afterEach(async () => {
    await disk.close()
  })
  await t.test('source in constructor', async () => {
    const passthrough = new DiskPassthrough(disk)
    await assert.rejects(() => passthrough.openSource())
    assert.strictEqual(passthrough.getBlockSize(), blockSize)
    assert.strictEqual(passthrough.getVirtualSize(), blockSize * nbBlocks)
    await consume(passthrough)
    assert.strictEqual(passthrough.getNbGeneratedBlock(), nbBlocks)
    assert.strictEqual(disk.closeDone, true)
  })

  await t.test('source open async', async () => {
    class DebugPT extends DiskPassthrough {
      async openSource() {
        return Promise.resolve(disk)
      }
    }
    const passthrough = new DebugPT()
    assert.throws(() => passthrough.source)
    await passthrough.init()
    assert.strictEqual(passthrough.getBlockSize(), blockSize)
    assert.strictEqual(passthrough.getVirtualSize(), blockSize * nbBlocks)
    await consume(passthrough)
    assert.strictEqual(passthrough.getNbGeneratedBlock(), nbBlocks)
    assert.strictEqual(disk.closeDone, true)
  })
})

// init and close can be called by each consumer of a shared disk (see Disk.init and Disk.close)
for (const [name, BasePassthrough] of [
  ['DiskPassthrough', DiskPassthrough],
  // its openSource is abstract, implemented below
  ['RandomDiskPassthrough', RandomDiskPassthrough as unknown as typeof DiskPassthrough],
] as const) {
  class CountingPassthrough extends BasePassthrough {
    nbOpenings = 0
    nbClosings = 0
    error: Error | undefined
    async openSource(): Promise<RandomAccessDisk> {
      this.nbOpenings++
      await setTimeout(10)
      if (this.error !== undefined) {
        throw this.error
      }
      const source = new DebugDisk({ nbBlocks: 5, blockSize: 1024, fillRate: 100 })
      source.close = async () => {
        this.nbClosings++
      }
      return source
    }
  }

  test(`${name} opens its source only once when initialized concurrently`, async () => {
    const disk = new CountingPassthrough(undefined)
    const inits = [disk.init(), disk.init()]
    assert.strictEqual(disk.isInitialized(), false, 'not initialized until the source is opened')
    await Promise.all(inits)
    await disk.init()
    assert.strictEqual(disk.nbOpenings, 1)
    assert.strictEqual(disk.isInitialized(), true)
  })

  test(`${name} gives the same error to each concurrent initialization`, async () => {
    const disk = new CountingPassthrough(undefined)
    disk.error = new Error('opening failed')
    const results = await Promise.allSettled([disk.init(), disk.init()])
    assert.deepStrictEqual(
      results.map(result => (result as PromiseRejectedResult).reason),
      [disk.error, disk.error]
    )
    assert.strictEqual(disk.nbOpenings, 1)
    assert.strictEqual(disk.isInitialized(), false)
    // there is nothing to close
    await disk.close()
    assert.strictEqual(disk.nbClosings, 0)
  })

  test(`${name} closes its source only once`, async () => {
    const disk = new CountingPassthrough(undefined)
    await disk.init()
    await Promise.all([disk.close(), disk.close()])
    await disk.close()
    assert.strictEqual(disk.nbClosings, 1)
  })

  test(`${name} closed while being opened closes the opened source`, async () => {
    const disk = new CountingPassthrough(undefined)
    const opening = disk.init()
    await disk.close()
    await opening
    assert.strictEqual(disk.nbOpenings, 1)
    assert.strictEqual(disk.nbClosings, 1)
  })

  test(`${name} is not opened once closed`, async () => {
    const disk = new CountingPassthrough(undefined)
    await disk.close()
    await assert.rejects(disk.init(), /closed disk/)
    assert.strictEqual(disk.nbOpenings, 0)
  })
}
