<template>
  <UiCard>
    <UiTitle>{{ t('configuration') }}</UiTitle>
    <VtsColumns v-if="hasSmartModeCriteria" :columns="3">
      <VtsColumn>
        <VtsTabularKeyValueList>
          <VtsTabularKeyValueRow :label="t('smart-mode')">
            <template #value>
              <VtsStatus status="enabled" />
            </template>
          </VtsTabularKeyValueRow>
          <VtsTabularKeyValueRow :label="t('power-state')">
            <template #value>
              <span v-if="smartModePowerState !== undefined" class="power-state">
                <VtsIcon size="small" :name="`object:vm:${toLower(smartModePowerState)}`" />
                {{ smartModePowerState }}
              </span>
            </template>
          </VtsTabularKeyValueRow>
        </VtsTabularKeyValueList>
      </VtsColumn>
      <VtsColumn>
        <VtsTabularKeyValueList>
          <VtsTabularKeyValueRow :label="t('resident-on')">
            <template #value>
              <div v-if="smartModePools !== undefined && smartModePools.included.length > 0" class="pools">
                <UiLink
                  v-for="pool in smartModePools.included"
                  :key="pool.id"
                  size="small"
                  icon="object:pool"
                  :to="{ name: '/pool/[id]/dashboard', params: { id: pool.id } }"
                >
                  {{ pool.name_label }}
                </UiLink>
              </div>
            </template>
          </VtsTabularKeyValueRow>
          <VtsTabularKeyValueRow :label="t('vms-tags')">
            <template #value>
              <UiTagsList v-if="includedTags.length > 0">
                <VtsTag v-for="tag in includedTags" :key="tag" :value="tag" />
              </UiTagsList>
            </template>
          </VtsTabularKeyValueRow>
        </VtsTabularKeyValueList>
      </VtsColumn>
      <VtsColumn>
        <VtsTabularKeyValueList>
          <VtsTabularKeyValueRow :label="t('not-resident-on')">
            <template #value>
              <div v-if="smartModePools !== undefined && smartModePools.excluded.length > 0" class="pools">
                <UiLink
                  v-for="pool in smartModePools.excluded"
                  :key="pool.id"
                  size="small"
                  icon="object:pool"
                  :to="{ name: '/pool/[id]/dashboard', params: { id: pool.id } }"
                >
                  {{ pool.name_label }}
                </UiLink>
              </div>
            </template>
          </VtsTabularKeyValueRow>
          <VtsTabularKeyValueRow :label="t('excluded-vms-tags')">
            <template #value>
              <UiTagsList>
                <VtsTag v-for="tag in excludedTags" :key="tag" :value="tag" />
              </UiTagsList>
            </template>
          </VtsTabularKeyValueRow>
        </VtsTabularKeyValueList>
      </VtsColumn>
    </VtsColumns>
    <VtsTabularKeyValueList v-else>
      <VtsTabularKeyValueRow :label="t('selection-query')" :value="selectionTypeLabel" />
      <VtsTabularKeyValueRow v-if="scopeQuery !== undefined" :label="t('scope')" :value="scopeQuery" />
    </VtsTabularKeyValueList>
  </UiCard>
</template>

<script setup lang="ts">
import { useXoBackedUpVmsUtils } from '@/modules/backup-job/composables/use-xo-backed-up-vms-utils.composable.ts'
import type { FrontXoVmBackupJob } from '@/modules/backup-job/remote-resources/use-xo-backup-job-collection.ts'
import VtsColumn from '@core/components/column/VtsColumn.vue'
import VtsColumns from '@core/components/columns/VtsColumns.vue'
import VtsIcon from '@core/components/icon/VtsIcon.vue'
import VtsStatus from '@core/components/status/VtsStatus.vue'
import VtsTabularKeyValueList from '@core/components/tabular-key-value-list/VtsTabularKeyValueList.vue'
import VtsTabularKeyValueRow from '@core/components/tabular-key-value-row/VtsTabularKeyValueRow.vue'
import VtsTag from '@core/components/tag/VtsTag.vue'
import UiCard from '@core/components/ui/card/UiCard.vue'
import UiLink from '@core/components/ui/link/UiLink.vue'
import UiTagsList from '@core/components/ui/tag/UiTagsList.vue'
import UiTitle from '@core/components/ui/title/UiTitle.vue'
import { toLower } from 'lodash-es'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const { backupJob } = defineProps<{ backupJob: FrontXoVmBackupJob }>()

const { t } = useI18n()

const {
  backedUpVmsExpression,
  hasSmartModeCriteria,
  selectionType,
  selectionTypeLabel,
  smartModePools,
  smartModePowerState,
  smartModeTags,
} = useXoBackedUpVmsUtils(() => backupJob.vms)

const scopeQuery = computed(() => (selectionType.value === 'smart' ? backedUpVmsExpression.value : undefined))

const includedTags = computed(() => smartModeTags.value?.included ?? [])

const excludedTags = computed(() => smartModeTags.value?.excluded ?? ['xo:no-bak'])
</script>

<style scoped lang="postcss">
.power-state {
  display: flex;
  align-items: center;
  gap: 0.8rem;
}

.pools {
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
}
</style>
