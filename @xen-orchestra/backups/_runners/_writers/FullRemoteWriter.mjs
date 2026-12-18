import { Task } from '@vates/task'

import { formatFilenameDate } from '../../_filenameDate.mjs'
import { getOldEntries } from '../../_getOldEntries.mjs'

import { MixinRemoteWriter } from './_MixinRemoteWriter.mjs'
import { AbstractFullWriter } from './_AbstractFullWriter.mjs'

export class FullRemoteWriter extends MixinRemoteWriter(AbstractFullWriter) {
  constructor(props) {
    super(props)

    this.run = Task.wrap(
      {
        properties: {
          id: props.remoteId,
          name: 'export',
          type: 'remote',

          // necessary?
          isFull: true,
        },
      },
      this.run
    )
  }

  /**
   * @param {object} params
   * @param {string} [params.checksum] - checksum of the stream data if known (full mirror of an unencrypted backup)
   */
  async _run({ checksum, maxStreamLength, timestamp, sizeContainer, stream, streamLength, vm, vmSnapshot }) {
    const settings = this._settings
    const job = this._job
    const scheduleId = this._schedule.id

    const adapter = this._adapter
    let metadata = await this._isAlreadyTransferred(timestamp)
    if (metadata !== undefined) {
      // @todo : should skip backup while being vigilant to not stuck the forked stream
      Task.info('This backup has already been transferred')
    }

    const oldBackups = getOldEntries(
      settings.exportRetention - 1,
      await adapter.listVmBackups(vm.uuid, _ => _.mode === 'full' && _.scheduleId === scheduleId),
      { longTermRetention: settings.longTermRetention, timezone: settings.timezone }
    )
    const deleteOldBackups = () => adapter.deleteFullVmBackups(oldBackups)

    const basename = formatFilenameDate(timestamp)

    const dataBasename = basename + '.xva'
    const dataFilename = this._vmBackupDir + '/' + dataBasename

    metadata = {
      jobId: job.id,
      mode: job.mode,
      scheduleId,
      timestamp,
      version: '2.0.0',
      vm,
      vmSnapshot,
      xva: './' + dataBasename,
    }

    const { skipDeleteOldEntries, deleteFirst } = settings
    if (!skipDeleteOldEntries && deleteFirst) {
      await deleteOldBackups()
    }

    let sizeOnDisk = 0
    await Task.run({ properties: { name: 'transfer' } }, async () => {
      await adapter.outputStream(dataFilename, stream, {
        checksum,
        maxStreamLength,
        streamLength,
        validator: tmpPath => adapter.isValidXva(tmpPath),
      })
      sizeOnDisk = await adapter.handler.getSizeOnDisk(dataFilename)
      try {
        const size = await adapter.handler.getSizeOnDisk(`${dataFilename}.checksum`)
        sizeOnDisk += size
      } catch (error) {
        if (error.code !== 'ENOENT') {
          throw error
        }
      }

      return { size: sizeContainer.size }
    })
    metadata.size = sizeContainer.size
    metadata.transferredSize = sizeContainer.size
    metadata.sizeOnDisk = sizeOnDisk
    metadata.tags = await this.getLongTermRetentionTags(metadata)
    this._metadataFileName = await adapter.writeVmBackupMetadata(vm.uuid, metadata)

    if (!skipDeleteOldEntries && !deleteFirst) {
      await deleteOldBackups()
    }

    // TODO: run cleanup?
  }
}
