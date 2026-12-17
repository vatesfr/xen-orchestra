<template>
  <UiPanelCard>
    <UiPanelCardTitle size="medium" :label="t('backed-up-vms')" :counter="backedUpVms.length" />
    <UiCollapsibleList v-if="backedUpVms.length > 0" tag="ul" :total-items="backedUpVms.length">
      <li v-for="{ id, vm, name, icon, iconTooltip } in backedUpVms" :key="id">
        <UiLink
          v-if="vm !== undefined"
          size="small"
          :icon
          :icon-tooltip
          :to="{ name: '/vm/[id]/dashboard', params: { id: vm.id } }"
        >
          {{ name }}
        </UiLink>
        <span v-else class="typo-body-regular-small">{{ name }}</span>
      </li>
    </UiCollapsibleList>
  </UiPanelCard>
</template>

<script lang="ts" setup>
import type { FrontXoBackupLog } from '@/modules/backup-log/remote-resources/use-xo-backup-log-collection.ts'
import { getBackupLogVmTasks } from '@/modules/backup-log/utils/xo-backup-log.util.ts'
import { useXoVmOperationLabel } from '@/modules/vm/composables/xo-vm-operation-label.composable.ts'
import { type FrontXoVm, useXoVmCollection } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import { getVmIcon } from '@/modules/vm/utils/xo-vm.util.ts'
import UiCollapsibleList from '@core/components/ui/collapsible-list/UiCollapsibleList.vue'
import UiLink from '@core/components/ui/link/UiLink.vue'
import UiPanelCard from '@core/components/ui/panel-card/UiPanelCard.vue'
import UiPanelCardTitle from '@core/components/ui/panel-card-title/UiPanelCardTitle.vue'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const { backupLog } = defineProps<{
  backupLog: FrontXoBackupLog
}>()

const { t } = useI18n()

const { getVmById } = useXoVmCollection()

const { getVmIconTooltip } = useXoVmOperationLabel()

const backedUpVms = computed(() =>
  getBackupLogVmTasks(backupLog).map(vmTask => {
    const id = vmTask.data?.id as FrontXoVm['id']
    const vm = getVmById(id)

    return {
      id,
      vm,
      name: vm?.name_label ?? vmTask.data?.name_label ?? id,
      icon: vm !== undefined ? getVmIcon(vm) : undefined,
      iconTooltip: getVmIconTooltip(vm),
    }
  })
)
</script>
