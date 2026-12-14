import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Task } from '@xen-orchestra/mixins/Tasks.mjs'

import { getDataMap } from './_getDataMap.mjs'

const DATA_MAP = [{ offset: 0, length: 65536, type: 0 }]

/**
 * Runs `getDataMap` in a task, against a source whose change tracking answers `answer`.
 */
async function run({ answer, baseDiskPath }) {
  const asked = []
  const esxi = {
    getDataMap: async (...args) => {
      asked.push(args)
      return answer
    },
  }

  const warnings = []
  const task = new Task({
    properties: { name: 'import' },
    onProgress: event => {
      if (event.type === 'warning') {
        warnings.push(event.message)
      }
    },
  })

  const dataMap = await task.run(() =>
    getDataMap({
      esxi,
      vmId: 'vm-1',
      datastoreName: 'ds main',
      diskPath: 'a.vm/vm-000001.vmdk',
      baseDiskPath,
      changeTracking: null,
    })
  )
  return { asked, dataMap, warnings }
}

test('getDataMap', async t => {
  await t.test('hands over what the change tracking answered', async () => {
    const { asked, dataMap, warnings } = await run({ answer: DATA_MAP, baseDiskPath: 'a.vm/vm.vmdk' })

    assert.deepEqual(dataMap, DATA_MAP)
    assert.deepEqual(warnings, [])
    const [vmId, datastoreName, diskPath, { baseDiskPath, changeTracking }] = asked[0]
    assert.deepEqual(
      { vmId, datastoreName, diskPath, baseDiskPath, changeTracking },
      {
        vmId: 'vm-1',
        datastoreName: 'ds main',
        diskPath: 'a.vm/vm-000001.vmdk',
        baseDiskPath: 'a.vm/vm.vmdk',
        changeTracking: null,
      }
    )
  })

  // the pass which reads it usually runs with the source shut down: the user has to know why it
  // lasts as long as a full import
  await t.test('warns when a delta was expected and the whole disk is read', async () => {
    const { dataMap, warnings } = await run({ answer: undefined, baseDiskPath: 'a.vm/vm.vmdk' })

    assert.equal(dataMap, undefined)
    assert.deepEqual(warnings, [
      'the change tracking of the source could not describe the changes of a.vm/vm-000001.vmdk since the previous import, the whole disk is transferred',
    ])
  })

  // a first pass reads the whole disk anyway when there is no map: nothing unexpected to report
  await t.test('does not warn on a first import', async () => {
    const { dataMap, warnings } = await run({ answer: undefined, baseDiskPath: undefined })

    assert.equal(dataMap, undefined)
    assert.deepEqual(warnings, [])
  })
})
