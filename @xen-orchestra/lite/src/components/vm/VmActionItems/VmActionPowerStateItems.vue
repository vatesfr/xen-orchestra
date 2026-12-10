<template>
  <VmPowerStateActionButton v-if="!exclude.start" :action="actions.start" />
  <MenuItem v-if="canStartOnHost || isStartingOnHost" accent="neutral" :busy="isStartingOnHost" icon="object:host">
    {{ t('action:start-on-host') }}
    <template #submenu>
      <MenuItem v-for="host in hosts" :key="host.$ref" accent="neutral" icon="object:host" @click="startOn(host)">
        <div class="wrapper">
          {{ host.name_label }}
          <div>
            <VtsIcon v-if="host.$ref === pool?.master" name="status:primary-circle" size="medium" class="star" />
            <PowerStateIcon :state="getHostState(host)" />
          </div>
        </div>
      </MenuItem>
    </template>
  </MenuItem>
  <VmPowerStateActionButton v-for="action in menuActions" :key="action" :action="actions[action]" />
</template>

<script lang="ts" setup>
import PowerStateIcon from '@/components/PowerStateIcon.vue'
import { useVmStartOnJob } from '@/jobs/vm-start-on.job.ts'
import { areSomeVmOperationAllowed } from '@/libs/vm.ts'
import { VM_OPERATION, VM_POWER_STATE } from '@/libs/xen-api/xen-api.enums.ts'
import type { XenApiHost, XenApiVm } from '@/libs/xen-api/xen-api.types.ts'
import VmPowerStateActionButton from '@/modules/vm/components/actions/VmPowerStateActionButton.vue'
import { useVmPowerStateActions } from '@/modules/vm/composables/vm-power-state-actions.composable.ts'
import type { VmPowerStateAction } from '@/modules/vm/utils/vm.util.ts'
import { useHostMetricsStore } from '@/stores/xen-api/host-metrics.store.ts'
import { useHostStore } from '@/stores/xen-api/host.store.ts'
import { usePoolStore } from '@/stores/xen-api/pool.store.ts'
import VtsIcon from '@core/components/icon/VtsIcon.vue'
import MenuItem from '@core/components/menu/MenuItem.vue'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'

const { vm, exclude = {} } = defineProps<{
  vm: XenApiVm
  exclude?: Partial<Record<VmPowerStateAction, boolean>>
}>()

const { t } = useI18n()

const { records: hosts } = useHostStore().subscribe()
const { pool } = usePoolStore().subscribe()
const { isHostRunning } = useHostMetricsStore().subscribe()

const selectedHost = ref<XenApiHost>()

const { run: runStartOn, isRunning: isStartingOnHost } = useVmStartOnJob(() => [vm], selectedHost)

const canStartOnHost = computed(() => areSomeVmOperationAllowed(vm, VM_OPERATION.START_ON))

function startOn(host: XenApiHost) {
  selectedHost.value = host
  runStartOn({ detached: true })
}

const MENU_ACTIONS: VmPowerStateAction[] = [
  'pause',
  'suspend',
  'resume',
  'reboot',
  'force-reboot',
  'shutdown',
  'force-shutdown',
]

const { actions } = useVmPowerStateActions(() => [vm])

const menuActions = computed(() => MENU_ACTIONS.filter(action => !exclude[action]))

const getHostState = (host: XenApiHost) => (isHostRunning(host) ? VM_POWER_STATE.RUNNING : VM_POWER_STATE.HALTED)
</script>

<style lang="postcss" scoped>
.wrapper {
  display: flex;
  justify-content: space-between;
  width: 100%;
}

.star {
  margin: 0 1rem;
}
</style>
