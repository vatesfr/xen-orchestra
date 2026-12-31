import { after, before, describe, it } from 'node:test'
import { strict as assert } from 'assert'

import fs from 'fs-extra'
import { delimiter, join } from 'path'
import { tmpdir } from 'os'

import NfsHandler from './nfs'

// `mount` and `umount` are replaced by scripts which only record their arguments: nothing is mounted,
// the mount point stays a local directory
describe('MountHandler', () => {
  const skip = process.getuid?.() === 0 && 'root can write in a read-only directory'
  let dir
  let previousPath

  before(async () => {
    dir = await fs.mkdtemp(join(tmpdir(), 'xo-fs-mount-'))
    for (const command of ['mount', 'umount']) {
      await fs.outputFile(join(dir, 'bin', command), `#!/bin/sh\necho "$@" > "${dir}/${command}.args"\n`, {
        mode: 0o755,
      })
    }
    previousPath = process.env.PATH
    process.env.PATH = join(dir, 'bin') + delimiter + previousPath
  })

  after(async () => {
    process.env.PATH = previousPath
    await fs.remove(dir)
  })

  // a mount point where any write fails
  const getHandler = async opts => {
    const handler = new NfsHandler({ url: 'nfs://example.org:/share' }, { mountsDir: join(dir, 'mounts'), ...opts })
    await fs.ensureDir(handler.getRealPath())
    await fs.chmod(handler.getRealPath(), 0o555)
    return handler
  }
  const getMountOptions = async () => (await fs.readFile(join(dir, 'mount.args'), 'utf8')).split(' ')[1].split(',')

  it('creates its keeper file on the mount by default', { skip }, async () => {
    const handler = await getHandler()

    await assert.rejects(handler.sync(), { code: 'EACCES' })

    assert.equal((await getMountOptions()).includes('ro'), false)
  })

  it('mounts with ro and writes nothing when readOnly', { skip }, async () => {
    const handler = await getHandler({ readOnly: true })

    await handler.sync()
    await handler.forget()

    assert.equal((await getMountOptions()).includes('ro'), true)
    assert.equal((await fs.readFile(join(dir, 'umount.args'), 'utf8')).trim(), handler.getRealPath())
  })
})
