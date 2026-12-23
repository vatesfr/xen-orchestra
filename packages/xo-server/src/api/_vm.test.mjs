import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { Task } from '@vates/task'
import Tasks from '@xen-orchestra/mixins/Tasks.mjs'

import { importMultipleFromEsxi } from './vm.mjs'

// the parts of `app` used by `importMultipleFromEsxi()`, with the real tasks mixin and an in-memory store
async function createApp({ migrationfromEsxi }) {
  let start
  const hooks = {
    on(name, fn) {
      if (name === 'start') {
        start = fn
      }
      return hooks
    },
  }
  const store = {
    async put() {},
    async *iterator() {},
  }
  const app = { getStore: async () => store, hooks, migrationfromEsxi }
  app.tasks = new Tasks(app)
  await start()
  return app
}

const VMS = ['1', '2', '3', '4']

describe('vm.importMultipleFromEsxi', () => {
  // imports the 4 VMs and aborts the whole import, as a user does, during the import of the VM `abortedDuring`
  async function abortDuring(abortedDuring, opts) {
    const imported = []
    let runningLog
    let finalLog
    const app = await createApp({
      // like the real import, it follows the abort of the task it runs in
      migrationfromEsxi: async ({ vm }) => {
        imported.push(vm)
        const signal = Task.abortSignal
        if (vm === abortedDuring) {
          for await (runningLog of app.tasks.list()) {
            await app.tasks.abort(runningLog.id)
          }
        } else {
          await new Promise(resolve => setImmediate(resolve))
        }
        signal.throwIfAborted()
        return `uuid of ${vm}`
      },
    })
    app.tasks.on('update', log => {
      finalLog = log
    })

    const error = await importMultipleFromEsxi.call(app, { ...opts, vms: VMS }).then(
      () => assert.fail('the import must fail'),
      error => error
    )
    await new Promise(resolve => setImmediate(resolve))
    return { error, finalLog, imported, runningLog }
  }

  for (const stopOnError of [false, true]) {
    it(`does not import the queued VMs once aborted, with stopOnError: ${stopOnError}`, async () => {
      const { finalLog, imported, runningLog } = await abortDuring('2', { concurrency: 2, stopOnError })

      assert.equal(runningLog.abortable, true)
      assert.deepEqual(imported, ['1', '2'])
      assert.equal(finalLog.status, 'failure')
      assert.deepEqual(
        finalLog.tasks.map(task => task.properties.name),
        ['importing vm 1', 'importing vm 2']
      )
    })
  }

  it('gives the VMs imported before the abort', async () => {
    const { error, imported } = await abortDuring('2', { concurrency: 1, stopOnError: false })

    assert.deepEqual(error.succeeded, { 1: 'uuid of 1' })
    assert.deepEqual(imported, ['1', '2'])
  })

  it('imports the other VMs after the failure of one, without an abort', async () => {
    const imported = []
    const app = await createApp({
      migrationfromEsxi: async ({ vm }) => {
        imported.push(vm)
        if (vm === '1') {
          throw new Error('import failure')
        }
        return `uuid of ${vm}`
      },
    })

    await assert.rejects(
      importMultipleFromEsxi.call(app, { concurrency: 2, stopOnError: false, vms: VMS }),
      ({ succeeded }) => {
        assert.deepEqual(succeeded, { 2: 'uuid of 2', 3: 'uuid of 3', 4: 'uuid of 4' })
        return true
      }
    )
    assert.deepEqual(imported, VMS)
  })
})
