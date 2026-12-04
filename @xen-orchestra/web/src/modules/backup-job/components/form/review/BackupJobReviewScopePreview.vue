<template>
  <div class="backup-job-review-scope-preview">
    <span class="count typo-body-regular-small">{{ countLabel }}</span>
    <BackupJobFormScopePreviewList :items />
  </div>
</template>

<script lang="ts" setup>
import BackupJobFormScopePreviewList, {
  type ScopePreviewItem,
} from '@/modules/backup-job/components/form/BackupJobFormScopePreviewList.vue'

defineProps<{
  items: ScopePreviewItem[]
  countLabel: string
  addedIds?: string[]
  deletedLabel?: string
}>()

const { t } = useI18n()

const addedIdSet = computed(() => new Set(addedIds))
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

  .item {
    display: inline-flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.8rem 1.6rem;
  }
}
</style>
