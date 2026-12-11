import type { FrontXoVm } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import type { VmActions } from '@core/types/object.type.ts'
import { useActionModal } from '@core/composables/modals/use-action-modal.ts'

export function useVmActionModal() {
  const { open } = useActionModal()

  function openVmActionModal(action: VmActions, vms: FrontXoVm[], onConfirm: () => void) {
    return open({
      props: {
        accent: 'info',
        action,
        object: 'vm',
        vmCount: vms.length,
        icon: 'status:info-picto',
      },
      events: {
        onConfirm,
      },
    })
  }

  return {
    openVmActionModal,
  }
}
