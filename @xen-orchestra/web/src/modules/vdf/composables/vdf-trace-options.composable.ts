import { useVdfInterfaces } from '@/modules/vdf/composables/vdf-interfaces.composable.ts'
import type { FrontXoVm } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import { VM_POWER_STATE } from '@vates/types'
import { computed, type Ref } from 'vue'
import { useI18n } from 'vue-i18n'

export function useVdfTraceOptions(poolVms: Ref<FrontXoVm[]>) {
  const { t } = useI18n()
  const { interfacesOf, areInterfacesReady } = useVdfInterfaces()

  const vmOptions = computed(() =>
    [...poolVms.value]
      .sort((vmA, vmB) => vmA.name_label.localeCompare(vmB.name_label))
      .map(vm => ({
        id: vm.id,
        name: vm.name_label,
        running: vm.power_state === VM_POWER_STATE.RUNNING,
        // the interfaces with an address: a VM with several picks one (vdf#36)
        interfaces: interfacesOf(vm)
          .filter(iface => iface.ips.length > 0)
          .map(iface => ({
            ip: iface.ips[0],
            network: iface.vif.$network,
            label: t('firewall:trace:interface:option', {
              device: iface.vif.device,
              network: iface.network?.name_label ?? '?',
              ip: iface.ips[0],
            }),
          })),
      }))
  )

  return { vmOptions, areInterfacesReady }
}
