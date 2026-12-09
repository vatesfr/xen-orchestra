<template>
  <MenuItem
    v-if="canRunVmOnHost || isRunning"
    accent="neutral"
    icon="object:host"
    :busy="isRunning"
    :restricted="isStartRestricted"
  >
    {{ t('action:start-on-host') }}
    <template #submenu>
      <MenuItem
        v-for="{ host, isRestricted } in hostItems"
        :key="host.id"
        accent="neutral"
        :restricted="isRestricted"
        @click="startOn(host)"
      >
        <VmStartOnHostState :host />
      </MenuItem>
    </template>
  </MenuItem>
</template>

<script lang="ts" setup>
import {
  type FrontXoHost,
  hostFields,
  useXoHostCollection,
} from '@/modules/host/remote-resources/use-xo-host-collection.ts'
import { useXoPoolCollection } from '@/modules/pool/remote-resources/use-xo-pool-collection.ts'
import { useCurrentUserPrivileges } from '@/modules/user/composables/use-current-user-privileges.composable.ts'
import VmStartOnHostState from '@/modules/vm/components/actions/start/VmStartOnHostState.vue'
import { useXoVmStartOnJob } from '@/modules/vm/jobs/xo-vm-start-on.job.ts'
import { type FrontXoVm, vmFields } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import { isVmAllowingOperation } from '@/modules/vm/utils/xo-vm.util.ts'
import MenuItem from '@core/components/menu/MenuItem.vue'

import { VM_OPERATIONS } from '@vates/types'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'

const { vm } = defineProps<{
  vm: FrontXoVm
}>()

const { t } = useI18n()
const selectedHost = ref<FrontXoHost | undefined>()

const { hostsByPool } = useXoHostCollection()
const { useGetPoolById } = useXoPoolCollection()

const pool = useGetPoolById(vm.$pool)

const hosts = computed(() => {
  if (!pool.value) {
    return []
  }

  return hostsByPool.value.get(pool.value.id) ?? []
})

const { run, isRunning } = useXoVmStartOnJob(() => [vm], selectedHost)

// We can't rely on canRun from useVmStartOnJob, because it checks if a host is selected.
const canRunVmOnHost = computed(() => {
  return isVmAllowingOperation(vm, VM_OPERATIONS.START_ON)
})

const { maybeCan } = useCurrentUserPrivileges()

const isStartRestricted = computed(
  () => !maybeCan({ resource: 'vm', action: 'start', objects: vm, knownFields: vmFields })
)

const hostItems = computed(() =>
  hosts.value.map(host => ({
    host,
    isRestricted: !maybeCan({ resource: 'host', action: 'allow-vm', objects: host, knownFields: hostFields }),
  }))
)

function startOn(host: FrontXoHost) {
  selectedHost.value = host
  run()
}
</script>
