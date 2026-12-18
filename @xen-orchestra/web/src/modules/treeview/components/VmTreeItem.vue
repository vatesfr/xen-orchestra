<template>
  <VtsTreeItem expanded :node-id="leaf.data.id">
    <UiTreeItemLabel :route="`/vm/${leaf.data.id}`" no-indent>
      {{ leaf.data.name_label }}
      <template #icon>
        <VtsIcon :name="vmIcon" :tooltip="vmIconTooltip" size="medium" />
      </template>
      <template #addons>
        <UiLoader
          v-if="isDeleting || hasPendingOperation"
          v-tooltip="{
            placement: 'top',
            content: isDeleting ? t('operation:destroy') : currentOperation,
          }"
        />
        <VtsActionsMenu :key="leaf.data.id" :disabled="isDeleting" placement="bottom-start">
          <VmActions :vm="leaf.data" />
        </VtsActionsMenu>
      </template>
    </UiTreeItemLabel>
  </VtsTreeItem>
</template>

<script lang="ts" setup>
import type { VmLeaf } from '@/modules/treeview/types/tree.type.ts'
import VmActions from '@/modules/vm/components/actions/VmActions.vue'
import { useXoVmUtils } from '@/modules/vm/composables/xo-vm-utils.composable.ts'
import { useXoVmDeleteJob } from '@/modules/vm/jobs/xo-vm-delete.job.ts'
import { getVmIcon, isVmOperationPending } from '@/modules/vm/utils/xo-vm.util.ts'
import VtsIcon from '@core/components/icon/VtsIcon.vue'
import VtsActionsMenu from '@core/components/menu/VtsActionsMenu.vue'
import VtsTreeItem from '@core/components/tree/VtsTreeItem.vue'
import UiLoader from '@core/components/ui/loader/UiLoader.vue'
import UiTreeItemLabel from '@core/components/ui/tree-item-label/UiTreeItemLabel.vue'
import { vTooltip } from '@core/directives/tooltip.directive.ts'
import { objectIcon } from '@core/icons'
import { VM_OPERATIONS } from '@vates/types'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const { leaf, removed } = defineProps<{
  leaf: VmLeaf
  removed: boolean
}>()

const { t } = useI18n()

const { powerState, hasPendingOperation, currentOperation, iconTooltip } = useXoVmUtils(() => leaf.data)

const { isRunning: isDeleteRunning } = useXoVmDeleteJob(() => leaf.data)

const isDeleting = computed(
  () => removed || isDeleteRunning.value || isVmOperationPending(leaf.data, VM_OPERATIONS.DESTROY)
)

const vmIcon = computed(() => (isDeleting.value ? objectIcon('vm', 'busy') : getVmIcon(leaf.data)))

const vmIconTooltip = computed(() =>
  isDeleting.value ? t('operation:destroy') : iconTooltip.value || powerState.value.text
)
</script>
