import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { setImmediate } from 'node:timers/promises'

import MetadataBackups from './metadata-backups.mjs'

const remoteId = 'remote-1'
const archiveId = `${remoteId}/xo-config-backups/schedule-1/20260101T000000Z`
const xoConfig = '{"users":[]}'

/**
 * @param {object} opts
 * @param {(config: string | Buffer) => Promise<void>} opts.importConfig
 * @param {boolean} [opts.proxy] - whether the remote is behind a proxy
 */
function createMixin({ importConfig, proxy = false }) {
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
    getRemoteWithCredentials: async () => ({ url: 'file:///backups', proxy: proxy ? 'proxy-1' : undefined }),
    getRemoteHandler: async () => ({
      readFile: async path => (path.endsWith('metadata.json') ? '{}' : Buffer.from(xoConfig)),
    }),
    // the proxy streams the logs of its own restore task
    callProxyMethod: async () =>
      (async function* () {
        yield { id: 'task-1', type: 'start', status: 'pending' }
        yield { id: 'task-1', type: 'end', status: 'success', result: xoConfig }
      })(),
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
