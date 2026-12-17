import type { FrontXoVbd } from '@/modules/vbd/remote-resources/use-xo-vbd-collection.ts'
import { type FrontXoVm, useXoVmCollection } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import { computed, type MaybeRefOrGetter, toValue } from 'vue'

/**
 * The VBD a VDI page shows: the one of the VM the page was opened from, else the first VBD of a VM, attached ones
 * first. A VBD of the control domain (a backup or an export reading the disk) is never picked.
 */
export function useVdiPageVbd(
  vbds: MaybeRefOrGetter<FrontXoVbd[]>,
  fromVmId: MaybeRefOrGetter<FrontXoVm['id'] | undefined>
) {
  const { getVmById } = useXoVmCollection()

  const vbd = computed(() => {
    const vmId = toValue(fromVmId)

    if (vmId !== undefined) {
      return toValue(vbds).find(vbd => vbd.VM === vmId)
    }

    const vmVbds = toValue(vbds).filter(vbd => getVmById(vbd.VM as FrontXoVm['id']) !== undefined)

    return vmVbds.find(vbd => vbd.attached) ?? vmVbds[0]
  })

  return { vbd }
}
