import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { Task } from '@vates/task'

import { HealthCheckVmBackup } from './HealthCheckVmBackup.mjs'

describe('HealthCheckVmBackup#run() after an abort', () => {
  it('stops waiting for the restored VM without waiting for its timeout', async () => {
    // resolved once the restored VM is started
    const { promise: pStarted, resolve: onStarted } = Promise.withResolvers()
    const xapi = {
      callAsync: async (...args) => {
        if (args.includes('VM.start')) {
          onStarted()
        }
      },
      // the restored VM never reaches the expected state: only an abort can end the wait
      waitObjectState: (ref, predicate, { signal } = {}) =>
        new Promise((resolve, reject) => {
          // as `Xapi#waitObjectState()` does, rejects right away when already aborted
          if (signal?.aborted) {
            reject(signal.reason)
          } else {
            signal?.addEventListener('abort', () => reject(signal.reason), { once: true })
          }
        }),
    }
    const healthCheck = new HealthCheckVmBackup({
      restoredVm: { $ref: 'vm-ref', $VIFs: [], tags: [], uuid: 'vm-uuid' },
      timeout: 60e3,
      xapi,
    })

    const vmTask = new Task({ skipSubtasksAfterAbort: true, onProgress() {} })
    const result = await vmTask
      .run(async () => {
        const pRun = healthCheck.run()
        await pStarted
        vmTask.abort()
        return Promise.race([
          pRun.then(
            () => 'resolved',
            error => error.name
          ),
          new Promise(resolve => setTimeout(resolve, 1e3, 'still waiting')),
        ])
      })
      .catch(error => error.name)

    assert.equal(result, 'AbortError')
  })
})
