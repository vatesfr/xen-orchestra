<template>
  <div class="backup-job-review-scope-preview">
    <span class="count typo-body-regular-small">{{ countLabel }}</span>
    <BackupJobFormScopePreviewList :items :added-ids />
    <UiOverridden v-if="deletedLabel">{{ deletedLabel }}</UiOverridden>
  </div>
</template>

<script lang="ts" setup>
import BackupJobFormScopePreviewList, {
  type ScopePreviewItem,
} from '@/modules/backup-job/components/form/BackupJobFormScopePreviewList.vue'
import UiOverridden from '@core/components/ui/overridden/UiOverridden.vue'

defineProps<{
  items: ScopePreviewItem[]
  countLabel: string
  addedIds?: string[]
  deletedLabel?: string
}>()
</script>

<style lang="postcss" scoped>
.backup-job-review-scope-preview {
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
  padding-block-end: 0.4rem;

  .count {
    color: var(--color-neutral-txt-secondary);
  }
}
</style>
