import { asyncMapSettled } from '@xen-orchestra/async-map'
import { createLogger } from '@xen-orchestra/log'
import { Task } from '@vates/task'

/**
 * @typedef {import('@vates/types').XenApiVm} XenApiVm
 * @typedef {import('@vates/types').XenApiVmWrapped} XenApiVmWrapped
 */

const { debug } = createLogger('xo:backups:replacedReplicas')

/**
 * Lists the replica VMs that become orphans once these retention entries are deleted. No later run would list them, and they would stay forever on the SR.
 * The target of the current run is never one of them
 *
 * @param {XenApiVmWrapped[]} entries - retention entries to delete
 * @param {(XenApiVm['$ref'] | undefined)[]} targetVmRefs - replica VMs written by the current run
 * @returns {XenApiVmWrapped[]}
 */
export function listFuturOrphanReplicas(entries, targetVmRefs) {
  const entryRefs = new Set(entries.map(vm => vm.$ref))
  const replicas = new Map()
  for (const { $snapshot_of: replica } of entries) {
    if (
      replica !== undefined &&
      !targetVmRefs.includes(replica.$ref) &&
      replica.snapshots.every(ref => entryRefs.has(ref))
    ) {
      replicas.set(replica.$ref, replica)
    }
  }
  return [...replicas.values()]
}

/**
 * Deletes the replica VMs listed by `listFuturOrphanReplicas()`, once their snapshots are deleted
 *
 * @param {XenApiVmWrapped[]} replicas
 * @returns {Promise<void>}
 */
export async function deleteOrphanReplicas(replicas) {
  await asyncMapSettled(replicas, async replica => {
    // may hold data written after its replication
    if (replica.power_state !== 'Halted' || replica.blocked_operations.start === undefined) {
      Task.warning('this replica is not handled by the retention anymore, it has been used since its replication', {
        vm: replica.uuid,
      })
      return
    }
    debug('deleting an orphan replica', { vm: replica.uuid })
    await replica.$destroy()
  })
}
