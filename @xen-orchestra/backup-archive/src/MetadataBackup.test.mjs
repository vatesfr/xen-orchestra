import { test } from 'node:test'
import { strict as assert } from 'node:assert'

import fs from 'fs-extra'
import tmp from 'tmp'
import * as uuid from 'uuid'
import { getHandler } from '@xen-orchestra/fs'
import { pFromCallback } from 'promise-toolbox'
import { rimraf } from 'rimraf'

/* eslint-disable n/no-missing-import */
import { deleteMetadataBackup } from './MetadataBackup.mjs'
/* eslint-enable n/no-missing-import */

const { beforeEach, afterEach, describe } = test

let handler, tempDir

beforeEach(async () => {
  tempDir = await pFromCallback(cb => tmp.dir(cb))
  handler = getHandler({ url: `file://${tempDir}` })
  await handler.sync()
})

afterEach(async () => {
  await handler.forget()
  await rimraf(tempDir)
})

describe('deleteMetadataBackup()', () => {
  test('removes the backup directory', async () => {
    const backupId = `xo-config-backups/${uuid.v4()}/20260101T000000Z`
    await fs.outputFile(`${tempDir}/${backupId}/data.json`, '{}')
    await fs.outputFile(`${tempDir}/${backupId}/metadata.json`, '{}')

    await deleteMetadataBackup(handler, backupId)

    assert.equal(await fs.pathExists(`${tempDir}/${backupId}`), false)
  })

  test('succeeds when the backup is already deleted', async () => {
    await deleteMetadataBackup(handler, `xo-pool-metadata-backups/${uuid.v4()}/${uuid.v4()}/20260101T000000Z`)
  })

  test('rejects a path which is not a metadata backup', async () => {
    await assert.rejects(
      deleteMetadataBackup(handler, `xo-vm-backups/${uuid.v4()}`),
      /not correspond to a metadata folder/
    )
  })
})
