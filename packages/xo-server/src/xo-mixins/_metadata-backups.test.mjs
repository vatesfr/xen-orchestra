import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { setImmediate } from 'node:timers/promises'

import MetadataBackups from './metadata-backups.mjs'

const remoteId = 'remote-1'
const archiveId = `${remoteId}/xo-config-backups/schedule-1/20260101T000000Z`
const xoConfig = '{"users":[]}'
const poolUuid = 'b7569d99-30f8-178a-7d94-801de3e29b5b'
const poolArchiveId = `${remoteId}/xo-pool-metadata-backups/schedule-1/${poolUuid}/20260101T000000Z`

/**
 * @param {object} opts
 * @param {(config: string | Buffer) => Promise<void>} opts.importConfig
 * @param {boolean} [opts.proxy] - whether the remote is behind a proxy
 * @param {object} [opts.proxyResult] - end log of the restore task of the proxy
 */
function createMixin({ importConfig, proxy = false, proxyResult = { status: 'success', result: xoConfig } }) {
  const app = {
    config: { getDuration: () => 0 },
    hooks: { on: () => {} },
    tasks: {
      // like the real handler, it gives the log of the task and its event to `onTaskUpdate`
      createExternalProgressHandler:
        ({ onTaskUpdate }) =>
        event => {
          const log = { ...event }
          log.$root = log
          onTaskUpdate(log, event)
        },
    },
    getRemoteWithCredentials: async () => ({
      enabled: true,
      url: 'file:///backups',
      proxy: proxy ? 'proxy-1' : undefined,
    }),
    getRemoteHandler: async () => ({
      readFile: async path => (path.endsWith('metadata.json') ? '{}' : Buffer.from(xoConfig)),
    }),
    // the proxy streams the logs of its own restore task
    callProxyMethod: async () =>
      (async function* () {
        yield { id: 'task-1', type: 'start', status: 'pending' }
        yield { id: 'task-1', type: 'end', ...proxyResult }
      })(),
    getXenServerIdByObject: () => 'server-1',
    getXenServerWithCredentials: async () => ({ host: '192.0.2.1', username: 'root', password: 'secret' }),
    importConfig,
  }

  return new MetadataBackups(app)
}

describe('metadataBackup.restoreMetadataBackup() of an XO config', () => {
  for (const proxy of [false, true]) {
    describe(proxy ? 'through a proxy' : 'from a local remote', () => {
      it('resolves once the config is imported', async () => {
        let imported
        const mixin = createMixin({
          proxy,
          importConfig: async config => {
            await setImmediate()
            imported = String(config)
          },
        })

        await mixin.restoreMetadataBackup({ id: archiveId })

        assert.equal(imported, xoConfig)
      })

      it('rejects when the config cannot be imported', async () => {
        const importError = new Error('invalid config')
        const mixin = createMixin({
          proxy,
          importConfig: async () => {
            await setImmediate()
            throw importError
          },
        })

        await assert.rejects(mixin.restoreMetadataBackup({ id: archiveId }), error => error === importError)
        assert.equal(mixin.runningMetadataRestores.size, 0)
      })
    })
  }
})

describe('metadataBackup.restoreMetadataBackup() of a pool through a proxy', () => {
  it('rejects with an Error when the restore task of the proxy fails', async () => {
    // a proxy sends the error of its task serialized
    const result = { code: 'ENOENT', message: 'ENOENT: no such file or directory', name: 'Error' }
    const mixin = createMixin({ proxy: true, proxyResult: { status: 'failure', result } })

    await assert.rejects(
      mixin.restoreMetadataBackup({ id: poolArchiveId, poolUuid }),
      error => error instanceof Error && error.message === result.message && error.code === 'ENOENT'
    )
    assert.equal(mixin.runningMetadataRestores.size, 0)
  })

  it('rejects with an Error when the result of the failed task has no message', async () => {
    const mixin = createMixin({ proxy: true, proxyResult: { status: 'failure', result: 'ENOENT' } })

    await assert.rejects(
      mixin.restoreMetadataBackup({ id: poolArchiveId, poolUuid }),
      error => error instanceof Error && error.message === 'metadata restore failed' && error.cause === 'ENOENT'
    )
  })
})

describe('metadataBackup.listMetadataBackups()', () => {
  it('leaves out a remote which does not answer instead of waiting for it', async t => {
    t.mock.timers.enable({ apis: ['setTimeout'] })
    const mixin = createMixin({})
    const poolArchives = { [poolUuid]: [{ id: poolArchiveId }] }
    mixin._listXoMetadataBackups = async () => []
    mixin._listPoolMetadataBackups = remoteId => (remoteId === 'stuck' ? new Promise(() => {}) : poolArchives)

    const promise = mixin.listMetadataBackups(['stuck', 'remote-1'])
    // let the listing of the other remote settle before the timeout fires
    await setImmediate()
    t.mock.timers.tick(30e3)

    assert.deepEqual(await promise, { xo: {}, pool: { 'remote-1': poolArchives } })
  })
})

describe('metadataBackup.getPoolMetadataBackup()', () => {
  it('reads the metadata of the backup without listing the remote', async () => {
    const mixin = createMixin({})
    const paths = []
    mixin._app.getRemoteHandler = async () => ({
      readFile: async path => {
        paths.push(path)
        return JSON.stringify({ pool: { uuid: poolUuid }, timestamp: 1 })
      },
    })
    mixin._listPoolMetadataBackups = () => assert.fail('the remote must not be listed')

    assert.deepEqual(await mixin.getPoolMetadataBackup(poolArchiveId), {
      id: poolArchiveId,
      backupRepository: remoteId,
      pool: { uuid: poolUuid },
      timestamp: 1,
      type: 'xo-pool-metadata-backup',
    })
    assert.deepEqual(paths, [`xo-pool-metadata-backups/schedule-1/${poolUuid}/20260101T000000Z/metadata.json`])
  })

  it('returns undefined when the backup does not exist', async () => {
    const mixin = createMixin({})
    mixin._app.getRemoteHandler = async () => ({
      readFile: async () => {
        throw Object.assign(new Error('ENOENT: no such file or directory'), { code: 'ENOENT' })
      },
    })

    assert.equal(await mixin.getPoolMetadataBackup(poolArchiveId), undefined)
  })

  it('rejects when the backup cannot be read', async () => {
    const readError = Object.assign(new Error('EIO: i/o error'), { code: 'EIO' })
    const mixin = createMixin({})
    mixin._app.getRemoteHandler = async () => ({
      readFile: async () => {
        throw readError
      },
    })

    await assert.rejects(mixin.getPoolMetadataBackup(poolArchiveId), error => error === readError)
  })

  it('returns undefined for a disabled remote', async () => {
    const mixin = createMixin({})
    mixin._app.getRemoteWithCredentials = async () => ({ enabled: false, url: 'file:///backups' })

    assert.equal(await mixin.getPoolMetadataBackup(poolArchiveId), undefined)
  })

  it('uses the listing of the proxy for a remote behind a proxy', async () => {
    const mixin = createMixin({ proxy: true })
    const archive = { id: poolArchiveId }
    mixin._listPoolMetadataBackups = async () => ({ [poolUuid]: [{ id: 'other' }, archive] })

    assert.equal(await mixin.getPoolMetadataBackup(poolArchiveId), archive)
    assert.equal(await mixin.getPoolMetadataBackup(`${poolArchiveId}0`), undefined)
  })
})
