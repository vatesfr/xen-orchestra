<template>
  <UiCard class="backup-job-form-smart-mode-criteria">
    <VtsTabularKeyValueList>
      <VtsTabularKeyValueRow v-if="smartModePowerState !== undefined" :label="t('power-state')">
        <template #value>
          <span class="power-state">
            <VtsIcon size="small" :name="`object:vm:${toLower(smartModePowerState)}`" />
            {{ smartModePowerState }}
          </span>
        </template>
      </VtsTabularKeyValueRow>
      <VtsTabularKeyValueRow v-for="{ label, pools } of poolCriteria" :key="label" :label>
        <template #value>
          <div class="pools">
            <UiLink
              v-for="pool of pools"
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
      <VtsTabularKeyValueRow v-for="{ label, tags } of tagCriteria" :key="label" :label>
        <template #value>
          <UiTagsList>
            <VtsTag v-for="tag of tags" :key="tag" :value="tag" />
          </UiTagsList>
        </template>
      </VtsTabularKeyValueRow>
      <VtsTabularKeyValueRow :label="t('scope-preview')">
        <template #value>
          <BackupJobReviewScopePreview :items :count-label="t('n-vms', { n: items.length })" />
        </template>
      </VtsTabularKeyValueRow>
    </VtsTabularKeyValueList>
  </UiCard>
</template>

<script lang="ts" setup>
import type { ScopePreviewItem } from '@/modules/backup-job/components/form/BackupJobFormScopePreviewList.vue'
import BackupJobReviewScopePreview from '@/modules/backup-job/components/form/review/BackupJobReviewScopePreview.vue'
import { useXoBackedUpVmsUtils } from '@/modules/backup-job/composables/use-xo-backed-up-vms-utils.composable.ts'
import type { FrontXoVmBackupJob } from '@/modules/backup-job/remote-resources/use-xo-backup-job-collection.ts'
import VtsIcon from '@core/components/icon/VtsIcon.vue'
import VtsTabularKeyValueList from '@core/components/tabular-key-value-list/VtsTabularKeyValueList.vue'
import VtsTabularKeyValueRow from '@core/components/tabular-key-value-row/VtsTabularKeyValueRow.vue'
import VtsTag from '@core/components/tag/VtsTag.vue'
import UiCard from '@core/components/ui/card/UiCard.vue'
import UiLink from '@core/components/ui/link/UiLink.vue'
import UiTagsList from '@core/components/ui/tag/UiTagsList.vue'
import { toLower } from 'lodash-es'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const { vms } = defineProps<{
  vms: FrontXoVmBackupJob['vms']
  items: ScopePreviewItem[]
}>()

const { t } = useI18n()

const { smartModePools, smartModePowerState, smartModeTags } = useXoBackedUpVmsUtils(() => vms)

const poolCriteria = computed(() =>
  [
    { label: t('resident-on'), pools: smartModePools.value?.included ?? [] },
    { label: t('not-resident-on'), pools: smartModePools.value?.excluded ?? [] },
  ].filter(({ pools }) => pools.length > 0)
)

const tagCriteria = computed(() =>
  [
    { label: t('vms-tags'), tags: smartModeTags.value?.included ?? [] },
    { label: t('excluded-vms-tags'), tags: smartModeTags.value?.excluded ?? [] },
  ].filter(({ tags }) => tags.length > 0)
)
</script>

<style lang="postcss" scoped>
.backup-job-form-smart-mode-criteria {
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
}
</style>
