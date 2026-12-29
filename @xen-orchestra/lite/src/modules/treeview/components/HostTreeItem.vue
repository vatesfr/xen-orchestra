<template>
  <VtsTreeItem :expanded="!branch.isCollapsed" :node-id="branch.dataId" :has-children="branch.hasChildren">
    <UiTreeItemLabel
      :route="{ name: '/host/[uuid]', params: { uuid: branch.data.uuid } }"
      icon="object:host"
      @toggle="branch.toggleCollapse()"
    >
      {{ branch.data.name_label || '(Host)' }}
      <template #icon>
        <VtsObjectIcon v-tooltip="powerState.text" type="host" size="medium" :state="hostState" />
      </template>
      <template #addons>
        <UiLoader v-if="removed || isChangingState" v-tooltip="!removed && currentOperation" />
        <VtsIcon v-if="isMaster" v-tooltip="t('master')" name="status:primary-circle" size="medium" />
        <UiCounter
          v-tooltip="t('running-vm', { count: runningVmsCount })"
          :value="runningVmsCount"
          accent="brand"
          size="small"
          variant="secondary"
        />
        <VtsActionsMenu :key="branch.dataId" :disabled="removed" placement="bottom-start">
          <HostMoreActions :host="branch.data" layout="change-state-submenu" />
        </VtsActionsMenu>
      </template>
    </UiTreeItemLabel>
  </VtsTreeItem>
</template>

<script lang="ts" setup>
import HostMoreActions from '@/modules/host/components/HostMoreActions.vue'
import { useHostUtils } from '@/modules/host/composables/host-utils.composable.ts'
import type { HostBranch } from '@/modules/treeview/types/tree.type.ts'
import { usePoolStore } from '@/stores/xen-api/pool.store.ts'
import { useVmStore } from '@/stores/xen-api/vm.store.ts'
import VtsIcon from '@core/components/icon/VtsIcon.vue'
import VtsActionsMenu from '@core/components/menu/VtsActionsMenu.vue'
import VtsObjectIcon from '@core/components/object-icon/VtsObjectIcon.vue'
import VtsTreeItem from '@core/components/tree/VtsTreeItem.vue'
import UiCounter from '@core/components/ui/counter/UiCounter.vue'
import UiLoader from '@core/components/ui/loader/UiLoader.vue'
import UiTreeItemLabel from '@core/components/ui/tree-item-label/UiTreeItemLabel.vue'
import { vTooltip } from '@core/directives/tooltip.directive.ts'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const { branch } = defineProps<{
  branch: HostBranch
  removed: boolean
}>()

const { t } = useI18n()

const { isMasterHost } = usePoolStore().subscribe()
const { runningVmsCountByHostRef } = useVmStore().subscribe()

const { getHostStatus, hostState, isChangingState, currentOperation } = useHostUtils(() => branch.data)
const powerState = computed(() => getHostStatus(hostState.value))

const isMaster = computed(() => isMasterHost(branch.data.$ref))

const runningVmsCount = computed(() => runningVmsCountByHostRef.value.get(branch.data.$ref) ?? 0)
</script>
