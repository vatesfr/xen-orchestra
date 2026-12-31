import { describe, test } from 'node:test'
import { strict as assert } from 'node:assert'
import { execFile } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { createWriteStream } from 'node:fs'
import { mkdtemp, open, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pipeline } from 'node:stream/promises'
import { promisify } from 'node:util'
import type { FileAccessor, RandomAccessDisk } from '@xen-orchestra/disk-transform'
import { toQcow2Stream } from '@xen-orchestra/qcow2'

import { openVmdk } from '../index.mjs'

const execFileAsync = promisify(execFile)

const MiB = 1024 * 1024
const GRAIN_SIZE = 64 * 1024

async function run(command: string, ...args: string[]): Promise<string> {
  const { stdout } = await execFileAsync(command, args)
  return stdout
}

const isAvailable = (command: string) =>
  run(command, '--version').then(
    () => true,
    () => false
  )
const hasQemu = (await isAvailable('qemu-img')) && (await isAvailable('qemu-io'))

/** the part of a `FileAccessor` used to read a disk, on local files */
function createLocalAccessor() {
  const handles = new Map<number, Awaited<ReturnType<typeof open>>>()
  const accessor = {
    async openFile(path: string) {
      const handle = await open(path)
      handles.set(handle.fd, handle)
      return handle.fd
    },
    async closeFile(fd: number) {
      await handles.get(fd)!.close()
      handles.delete(fd)
    },
    async getSize(path: string) {
      return (await stat(path)).size
    },
    async read(fd: number, buffer: Buffer, position: number) {
      return handles.get(fd)!.read(buffer, 0, buffer.length, position)
    },
  }
  return accessor as unknown as FileAccessor
}

const openLocal = (path: string) => openVmdk({ accessor: createLocalAccessor(), path })

async function readContent(disk: RandomAccessDisk): Promise<Buffer> {
  const content = Buffer.alloc(disk.getVirtualSize())
  for (const index of disk.getBlockIndexes()) {
    const { data } = await disk.readBlock(index)
    data.copy(content, index * disk.getBlockSize())
  }
  return content
}

/** compressible data, a hole, random data, and something in the last sector */
function createContent(size: number): Buffer {
  const content = Buffer.alloc(size)
  content.fill(0x42, 0, 3 * MiB)
  randomBytes(5 * MiB).copy(content, 40 * MiB)
  content.write('end of the disk', size - 32)
  return content
}

async function withDir(fn: (dir: string) => Promise<void>) {
  const dir = await mkdtemp(join(tmpdir(), 'xo-vmdk-'))
  try {
    await fn(dir)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}

describe('openVmdk', { skip: hasQemu ? false : 'qemu-img or qemu-io is not available' }, () => {
  for (const subformat of ['monolithicSparse', 'streamOptimized']) {
    for (const [name, size] of [
      ['aligned on a grain', 64 * MiB],
      ['not aligned on a grain', 64 * MiB + 5 * 512],
    ] as const) {
      test(`${subformat}, size ${name}`, () =>
        withDir(async dir => {
          const [raw, vmdk, qcow2] = ['source.raw', 'disk.vmdk', 'result.qcow2'].map(file => join(dir, file))
          const content = createContent(size)
          await writeFile(raw, content)
          await run('qemu-img', 'convert', '-f', 'raw', '-O', 'vmdk', '-o', `subformat=${subformat}`, raw, vmdk)

          const disk = await openLocal(vmdk)
          assert.equal(disk.getVirtualSize(), size)
          assert.equal(disk.getBlockSize(), GRAIN_SIZE)
          assert.equal(disk.isDifferencing(), false)
          assert.equal(disk.hasBlock((20 * MiB) / GRAIN_SIZE), false, 'the hole is not allocated')
          assert.ok((await readContent(disk)).equals(content))

          await pipeline(await toQcow2Stream(disk), createWriteStream(qcow2))
          await disk.close()
          const compared = await run('qemu-img', 'compare', '-f', 'raw', '-F', 'qcow2', raw, qcow2)
          assert.match(compared, /Images are identical/)
        }))
    }
  }

  test('zeroed grain', () =>
    withDir(async dir => {
      const vmdk = join(dir, 'disk.vmdk')
      await run('qemu-img', 'create', '-f', 'vmdk', '-o', 'zeroed_grain=on', vmdk, '10M')
      await run('qemu-io', '-f', 'vmdk', '-c', 'write -P 0x42 0 128k', '-c', 'write -z 64k 64k', vmdk)

      const disk = await openLocal(vmdk)
      assert.deepEqual(disk.getBlockIndexes(), [0, 1])
      assert.ok((await disk.readBlock(0)).data.equals(Buffer.alloc(GRAIN_SIZE, 0x42)))
      assert.ok((await disk.readBlock(1)).data.equals(Buffer.alloc(GRAIN_SIZE)))
      await disk.close()
    }))

  test('delta opened alone', () =>
    withDir(async dir => {
      const [base, delta] = ['base.vmdk', 'delta.vmdk'].map(file => join(dir, file))
      await run('qemu-img', 'create', '-f', 'vmdk', base, '10M')
      await run('qemu-io', '-f', 'vmdk', '-c', 'write -P 1 0 1M', base)
      await run('qemu-img', 'create', '-f', 'vmdk', '-b', base, '-F', 'vmdk', delta)
      await run('qemu-io', '-f', 'vmdk', '-c', 'write -P 2 128k 64k', delta)

      const disk = await openLocal(delta)
      assert.equal(disk.isDifferencing(), true)
      assert.deepEqual(disk.getBlockIndexes(), [2])
      assert.ok((await disk.readBlock(2)).data.equals(Buffer.alloc(GRAIN_SIZE, 2)))
      await assert.rejects(disk.openParent(), /base\.vmdk/)
      await disk.close()
    }))

  test('split disk', () =>
    withDir(async dir => {
      const vmdk = join(dir, 'split.vmdk')
      await run('qemu-img', 'create', '-f', 'vmdk', '-o', 'subformat=twoGbMaxExtentSparse', vmdk, '3G')
      assert.match((await readFile(vmdk)).toString(), /^# Disk DescriptorFile/)
      await assert.rejects(openLocal(vmdk), /separate descriptor.*twoGbMaxExtentSparse/)
      await assert.rejects(openLocal(join(dir, 'split-s001.vmdk')), /split disks are not supported/)
    }))
})
