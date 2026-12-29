import { strict as assert } from 'node:assert'
import { mkdir, mkdtemp, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, beforeEach, describe, it, mock } from 'node:test'
import { parse } from 'xo-remote-parser'

// stands for the handlers of `@xen-orchestra/fs`: nothing is mounted
let mountsDir
const handlers = []
let failingDevice
mock.module('@xen-orchestra/fs', {
  namedExports: {
    getHandler(remote, options) {
      const { host, path } = parse(remote.url)
      const realPath = join(mountsDir, String(handlers.length))
      const handler = {
        device: `//${host}/${path}`,
        options,
        remote,
        synced: false,
        getRealPath: () => realPath,
        async sync() {
          // the mount point is created before the share is mounted
          await mkdir(realPath)
          if (handler.device === failingDevice) {
            throw new Error('mount error(13): Permission denied')
          }
          handler.synced = true
        },
        async forget() {
          handler.synced = false
        },
      }
      handlers.push(handler)
      return handler
    },
  },
})

const { mountShares, toSmbUrl } = await import('./_smbMounts.mjs')

describe('toSmbUrl()', () => {
  it('gives the domain of the account, WORKGROUP when it has none', () => {
    const parseAccount = username => {
      const { domain, username: user } = parse(toSmbUrl({ host: 'hv', share: 'C$', username, password: 'p' }))
      return { domain, user }
    }
    assert.deepEqual(parseAccount('Administrator'), { domain: 'WORKGROUP', user: 'Administrator' })
    assert.deepEqual(parseAccount('.\\Administrator'), { domain: 'WORKGROUP', user: 'Administrator' })
    assert.deepEqual(parseAccount('CORP\\jdoe'), { domain: 'CORP', user: 'jdoe' })
  })

  for (const password of ['simple', 'p@ss:w\\\\ord', 'a?b#c%20&d=e/f', '@CORP\\\\host\0share', ' é日本 ']) {
    it(`keeps the password ${JSON.stringify(password)}`, () => {
      const parsed = parse(toSmbUrl({ host: '192.168.1.66', share: 'C$', username: 'CORP\\jdoe', password }))

      assert.deepEqual(
        { type: parsed.type, host: parsed.host, path: parsed.path, password: parsed.password },
        { type: 'smb', host: '192.168.1.66', path: 'C$', password }
      )
    })
  }
})

describe('mountShares()', () => {
  const connection = { host: '192.168.1.66', username: 'Administrator', password: 'secret' }

  before(async () => {
    mountsDir = await mkdtemp(join(tmpdir(), 'xo-hyperv-mounts-'))
  })
  after(() => rm(mountsDir, { recursive: true }))
  beforeEach(() => {
    handlers.length = 0
    failingDevice = undefined
  })

  it('mounts each share once, read-only, and locates the files in it', async () => {
    const mounts = await mountShares({
      ...connection,
      paths: ['C:\\vms\\os.vhdx', 'c:\\vms\\os_1.avhdx', 'D:\\data\\data.vhdx', '\\\\nas\\vms\\shared\\disk.vhdx'],
      remoteOptions: { mountsDir: '/run/xo-server/mounts', useSudo: true },
    })

    assert.deepEqual(
      handlers.map(handler => handler.device),
      ['//192.168.1.66/C$', '//192.168.1.66/D$', '//nas/vms']
    )
    for (const handler of handlers) {
      assert.equal(handler.synced, true)
      assert.deepEqual(handler.options, { mountsDir: '/run/xo-server/mounts', useSudo: true, readOnly: true })
      assert.equal(handler.remote.id, undefined)
    }
    assert.deepEqual(mounts.value('C:\\vms\\os_1.avhdx'), { handler: handlers[0], path: 'vms/os_1.avhdx' })
    assert.deepEqual(mounts.value('\\\\NAS\\vms\\shared\\disk.vhdx'), {
      handler: handlers[2],
      path: 'shared/disk.vhdx',
    })

    await mounts.dispose()

    assert.deepEqual(
      handlers.map(handler => handler.synced),
      [false, false, false]
    )
    assert.deepEqual(await readdir(mountsDir), [])
  })

  it('refuses to locate a file of a share it has not mounted', async () => {
    const mounts = await mountShares({ ...connection, paths: ['C:\\vms\\os.vhdx'] })
    try {
      assert.throws(() => mounts.value('D:\\vms\\os_1.avhdx'), {
        code: 'HYPERV_SHARE_NOT_MOUNTED',
        message: /D:\\vms\\os_1\.avhdx.*\/\/192\.168\.1\.66\/d\$/,
      })
    } finally {
      await mounts.dispose()
    }
  })

  it('unmounts the shares already mounted when one cannot be', async () => {
    failingDevice = '//192.168.1.66/D$'

    await assert.rejects(mountShares({ ...connection, paths: ['C:\\vms\\os.vhdx', 'D:\\data\\data.vhdx'] }), {
      code: 'HYPERV_SMB_MOUNT_FAILED',
      share: 'D$',
      message: /\/\/192\.168\.1\.66\/d\$.*Permission denied/,
    })

    assert.equal(handlers[0].synced, false)
    assert.deepEqual(await readdir(mountsDir), [])
  })
})
