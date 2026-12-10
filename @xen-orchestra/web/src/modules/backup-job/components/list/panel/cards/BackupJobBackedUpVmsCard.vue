<template>
  <UiPanelCard class="backup-job-backed-up-vms-card">
    <UiPanelCardTitle size="medium" :label="t('backed-up-vms')" :counter="backedUpVmsCount" />
    <div>
      <VtsCardRowKeyValue v-if="!hasSmartModeCriteria">
        <template #key>{{ t('selection-query') }}</template>
        <template #value>{{ selectionTypeLabel }}</template>
      </VtsCardRowKeyValue>
      <VtsCardRowKeyValue v-if="scopeQuery !== undefined" truncate align-top>
        <template #key>{{ t('scope') }}</template>
        <template #value>{{ scopeQuery }}</template>
      </VtsCardRowKeyValue>
      <VtsCardRowKeyValue v-if="hasSmartModeCriteria">
        <template #key>
          {{ t('smart-mode') }}
        </template>
        <template #value>
          <VtsStatus status="enabled" />
        </template>
      </VtsCardRowKeyValue>
      <template v-if="hasSmartModeCriteria">
        <VtsDivider class="divider" type="stretch" />
        <VtsCardRowList class="content">
          <VtsCardRowKeyValue v-if="smartModePowerState !== undefined">
            <template #key>
              {{ t('power-state') }}
            </template>
            <template #value>
              <span class="smart-mode-power-state-value">
                <VtsIcon size="small" :name="`object:vm:${toLower(smartModePowerState)}`" />
                {{ smartModePowerState }}
              </span>
            </template>
          </VtsCardRowKeyValue>
          <template v-if="smartModePools !== undefined">
            <BackupJobSmartModePoolItem
              v-for="(pool, index) in smartModePools.included"
              :key="pool.id"
              :pool
              :label="index === 0 ? t('resident-on') : undefined"
            />
            <BackupJobSmartModePoolItem
              v-for="(pool, index) in smartModePools.excluded"
              :key="pool.id"
              :pool
              :label="index === 0 ? t('not-resident-on') : undefined"
            />
          </template>
          <template v-if="smartModeTags !== undefined">
            <BackupJobSmartModeTagsItem :tags="smartModeTags.included" :label="t('vms-tags')" />
            <BackupJobSmartModeTagsItem :tags="smartModeTags.excluded" :label="t('excluded-vms-tags')" />
          </template>
        </VtsCardRowList>
      </template>
      <template v-if="backedUpVmsCount > 0">
        <VtsDivider class="divider" type="stretch" />
        <UiCollapsibleList tag="ul" :total-items="backedUpVmsCount">
          <li v-for="{ vm, icon, iconTooltip } in backedUpVmLinks" :key="vm.id">
            <UiLink size="small" :icon :icon-tooltip :to="{ name: '/vm/[id]/dashboard', params: { id: vm.id } }">
              {{ vm.name_label }}
            </UiLink>
          </li>
        </UiCollapsibleList>
      </template>
    </div>
  </UiPanelCard>
</template>

<script lang="ts" setup>
import BackupJobSmartModePoolItem from '@/modules/backup-job/components/list/panel/card-items/BackupJobSmartModePoolItem.vue'
import BackupJobSmartModeTagsItem from '@/modules/backup-job/components/list/panel/card-items/BackupJobSmartModeTagsItem.vue'
import { useXoBackedUpVmsUtils } from '@/modules/backup-job/composables/use-xo-backed-up-vms-utils.composable.ts'
import type { FrontXoVmBackupJob } from '@/modules/backup-job/remote-resources/use-xo-backup-job-collection.ts'
import { useXoVmOperationLabel } from '@/modules/vm/composables/xo-vm-operation-label.composable.ts'
import { getVmIcon } from '@/modules/vm/utils/xo-vm.util.ts'
import VtsCardRowKeyValue from '@core/components/card/VtsCardRowKeyValue.vue'
import VtsCardRowList from '@core/components/card/VtsCardRowList.vue'
import VtsDivider from '@core/components/divider/VtsDivider.vue'
import VtsIcon from '@core/components/icon/VtsIcon.vue'
import VtsStatus from '@core/components/status/VtsStatus.vue'
import UiCollapsibleList from '@core/components/ui/collapsible-list/UiCollapsibleList.vue'
import UiLink from '@core/components/ui/link/UiLink.vue'
import UiPanelCard from '@core/components/ui/panel-card/UiPanelCard.vue'
import UiPanelCardTitle from '@core/components/ui/panel-card-title/UiPanelCardTitle.vue'
import { toLower } from 'lodash-es'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const { backedUpVms: rawBackedUpVms } = defineProps<{
  backedUpVms: FrontXoVmBackupJob['vms']
}>()

const { t } = useI18n()

const {
  backedUpVms,
  backedUpVmsCount,
  backedUpVmsExpression,
  smartModePools,
  smartModePowerState,
  smartModeTags,
  hasSmartModeCriteria,
  selectionType,
  selectionTypeLabel,
} = useXoBackedUpVmsUtils(() => rawBackedUpVms)

const scopeQuery = computed(() => (selectionType.value === 'smart' ? backedUpVmsExpression.value : undefined))

const { getVmIconTooltip } = useXoVmOperationLabel()

const backedUpVmLinks = computed(() =>
  backedUpVms.value.map(vm => ({ vm, icon: getVmIcon(vm), iconTooltip: getVmIconTooltip(vm) }))
)
</script>

<style scoped lang="postcss">
.backup-job-backed-up-vms-card {
  .divider {
    margin-block: 1.6rem;
  }

  .content {
    .smart-mode-power-state-value {
      display: flex;
      align-items: center;
      gap: 0.8rem;
    }
  }
}
</style>
