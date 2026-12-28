import { AbstractAggregatedRemoteWriter } from './_AbstractAggregatedRemoteWriter.mjs'
import { runCleanupStep } from '../_runCleanupStep.mjs'

export class AggregatedIncrementalRemoteWriter extends AbstractAggregatedRemoteWriter {
  /**
   * the backup can land on any of the adapters, the compression is only known if they all use the same one
   * (based on the adapters since the child writers are only created in beforeBackup())
   * @returns {string | undefined} see RemoteAdapter#getVhdDirectoryCompression
   */
  getVhdDirectoryCompression() {
    const compressions = new Set(Object.values(this.adapters).map(adapter => adapter.getVhdDirectoryCompression()))
    return compressions.size === 1 ? [...compressions][0] : undefined
  }

  async deleteOldBackupsOnAdapter(adapter, backups) {
    await adapter.deleteDeltaVmBackups(backups)
  }

  /**
   *
   * @param {Map<string,string>} baseUuidToSrcVdi
   */
  async checkBaseVdis(baseUuidToSrcVdi) {
    let selectedCopy = new Map()
    for (const writer of this.writers) {
      const copy = new Map(baseUuidToSrcVdi)
      await writer.checkBaseVdis(copy)
      if (copy.size > 0) {
        // there can be multiple candidates
        // we use the last one in this case
        this.mainWriter = writer
        selectedCopy = copy
      }
    }
    // update the parameter with our best candidate
    // that can be an empty map
    baseUuidToSrcVdi.forEach((_, key) => {
      if (!selectedCopy.has(key)) {
        baseUuidToSrcVdi.delete(key)
      }
    })
  }

  // take the lock on every adapters with this VM
  // cleanup if deleteFirst is selected
  async beforeBackup() {
    await this.setupWriters()
    await Promise.all(this.writers.map(writer => writer.beforeBackup()))

    await this.setOldBackups()
    if (this.props.settings.deleteFirst) {
      await this.deleteOldBackups()
    }
  }

  async prepare({ isFull }) {
    if (this.mainWriter === undefined) {
      // use the remote with the most empty space for starting a new chain
      const mainAdapter = await this.computeAdapterCandidate()
      this.mainWriter = this.getWriterByAdapter(mainAdapter)
    }
    await Promise.all(this.writers.map(writer => writer.prepare({ isFull })))
  }
  // write only on the main writer
  transfer(args) {
    return this.mainWriter.transfer(args)
  }

  // remove the backups and remove the entries
  async cleanup() {
    if (!this.props.settings.deleteFirst) {
      await runCleanupStep('destination retention', () => this.deleteOldBackups())
    }
    await Promise.all(this.writers.map(writer => writer.cleanup()))
  }
  // cleanVM on all, since we may want to delete a chani
  // that is not on the main writer
  async afterBackup() {
    await Promise.all(this.writers.map(writer => writer.afterBackup()))
  }

  healthCheck() {
    return this.mainWriter.healthCheck()
  }
}
