import { Task } from '@xen-orchestra/mixins/Tasks.mjs'

/**
 * Blocks of a disk to read, from the change tracking of the source, in the current task.
 *
 * Asked in both cases: the blocks written since `baseDiskPath`, or every block the disk uses.
 *
 * @param {object} options
 * @param {object} options.esxi - the connection to the source
 * @param {string} options.vmId
 * @param {string} options.datastoreName
 * @param {string} options.diskPath - the disk being imported
 * @param {string} [options.baseDiskPath] - the disk a previous import already read
 * @param {object | null} [options.changeTracking] - as `esxi.getDataMap` takes it
 * @returns {Promise<Array<{ length: number, offset: number, type: number }> | undefined>}
 * `undefined` when the host cannot answer, the whole disk is then read
 */
export async function getDataMap({ esxi, vmId, datastoreName, diskPath, baseDiskPath, changeTracking }) {
  const dataMap = await esxi.getDataMap(vmId, datastoreName, diskPath, {
    baseDiskPath,
    changeTracking,
    signal: Task.abortSignal,
  })
  if (dataMap === undefined && baseDiskPath !== undefined) {
    // this pass usually runs with the source shut down: a whole disk instead of a delta is what makes
    // it last, the user has to know why
    Task.warning(
      `the change tracking of the source could not describe the changes of ${diskPath} since the previous import, the whole disk is transferred`
    )
  }
  return dataMap
}
