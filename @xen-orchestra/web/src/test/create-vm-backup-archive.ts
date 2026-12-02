import type { FrontXoVmBackupArchive } from '@/modules/vm/remote-resources/use-xo-vm-backup-archive-collection.ts'
import type { FrontXoVm } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'

/**
 * Builds a `FrontXoVmBackupArchive` of `vm`, made in `mode` at `timestamp`, with the id `archive-<vm id>-<timestamp>`:
 * only the fields the backed up VMs are read from.
 */
export function createVmBackupArchive(vm: FrontXoVm, mode: FrontXoVmBackupArchive['mode'], timestamp: number) {
  return {
    id: `archive-${vm.id}-${timestamp}`,
    vm: { uuid: vm.id, name_label: vm.name_label, tags: vm.tags },
    mode,
    timestamp,
  } as unknown as FrontXoVmBackupArchive
}
