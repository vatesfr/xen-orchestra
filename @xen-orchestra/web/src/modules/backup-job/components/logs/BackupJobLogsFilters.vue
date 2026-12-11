<template>
  <div class="backup-job-logs-filters">
    <UiDropdownButton
      v-if="uiStore.isSmall"
      :selected="areFiltersOpen"
      size="small"
      variant="secondary"
      @click="areFiltersOpen = !areFiltersOpen"
    >
      {{ t('filters') }}
    </UiDropdownButton>
    <UiActionsTitle v-else>{{ t('filters') }}</UiActionsTitle>
    <div v-if="!uiStore.isSmall || areFiltersOpen" class="filter-selects">
      <VtsFilterSelect :id="statusSelectId">{{ t('status') }}</VtsFilterSelect>
      <VtsFilterSelect :id="scheduleSelectId">{{ t('schedule') }}</VtsFilterSelect>
    </div>
  </div>
</template>

<script lang="ts" setup>
import type { FormSelectId } from '@core/packages/form-select'
import VtsFilterSelect from '@core/components/select/VtsFilterSelect.vue'
import UiActionsTitle from '@core/components/ui/actions-title/UiActionsTitle.vue'
import UiDropdownButton from '@core/components/ui/dropdown-button/UiDropdownButton.vue'
import { useUiStore } from '@core/stores/ui.store.ts'
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'

defineProps<{
  statusSelectId: FormSelectId
  scheduleSelectId: FormSelectId
}>()

const { t } = useI18n()

const uiStore = useUiStore()

const areFiltersOpen = ref(false)
</script>

<style lang="postcss" scoped>
.backup-job-logs-filters {
  display: flex;
  align-items: center;
  gap: 1.6rem;

  .filter-selects {
    display: flex;
    flex-wrap: wrap;
    gap: 0.8rem;
  }

  @media (--small) {
    &,
    .filter-selects {
      flex-direction: column;
      align-items: flex-start;
    }
  }

  @media (--large) {
    display: grid;
    grid-template-columns: subgrid;

    .filter-selects {
      grid-column: 2 / -1;
      margin-inline-start: 1.9rem;
    }
  }
}
</style>
