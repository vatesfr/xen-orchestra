<template>
  <VtsTreeItem :node-id="leaf.dataId" expanded>
    <UiTreeItemLabel :route="{ name: '/vm/[uuid]', params: { uuid: leaf.data.uuid } }" no-indent>
      {{ leaf.data.name_label || '(VM)' }}
      <template #icon>
        <VtsObjectIcon v-tooltip="vmIconTooltip" :state="vmState" size="medium" type="vm" />
      </template>
      <template #addons>
        <UiLoader
          v-if="isDeleting || isChangingState"
          v-tooltip="{ placement: 'top', content: isDeleting ? t('operation:destroy') : currentOperation }"
        />
        <VtsActionsMenu :key="leaf.dataId" :disabled="isDeleting" placement="bottom-start">
          <VmActions :vm="leaf.data" />
        </VtsActionsMenu>
      </template>
    </UiTreeItemLabel>
  </VtsTreeItem>
</template>

<script lang="ts" setup>
import { useVmDeleteJob } from '@/jobs/vm-delete.job.ts'
import type { VmLeaf } from '@/modules/treeview/types/tree.type.ts'
import VmActions from '@/modules/vm/components/actions/VmActions.vue'
import { useVmOperation } from '@/modules/vm/composables/vm-operation.composable.ts'
import { useVmUtils } from '@/modules/vm/composables/vm-utils.composable.ts'
import VtsActionsMenu from '@core/components/menu/VtsActionsMenu.vue'
import VtsObjectIcon from '@core/components/object-icon/VtsObjectIcon.vue'
import VtsTreeItem from '@core/components/tree/VtsTreeItem.vue'
import UiLoader from '@core/components/ui/loader/UiLoader.vue'
import UiTreeItemLabel from '@core/components/ui/tree-item-label/UiTreeItemLabel.vue'
import { vTooltip } from '@core/directives/tooltip.directive.ts'
import { toLower } from 'lodash-es'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const { leaf, removed } = defineProps<{
  leaf: VmLeaf
  removed: boolean
}>()

const { t } = useI18n()

const { isChangingState, currentOperation } = useVmOperation(() => leaf.data)
const { powerState } = useVmUtils(() => leaf.data)

const { isRunning: isDeleteRunning } = useVmDeleteJob(() => leaf.data)

const isDeleting = computed(() => removed || isDeleteRunning.value)

const vmState = computed(() => (isDeleting.value ? 'busy' : toLower(leaf.data.power_state)))

const vmIconTooltip = computed(() => (isDeleting.value ? t('operation:destroy') : powerState.value.text))
</script>
