<template>
  <div class="vts-query-builder" role="search">
    <label :for="id" class="typo-body-regular-small label">
      {{ t('query-builder:label') }}
    </label>
    <div class="input-container">
      <UiInput
        :id
        v-model="filter"
        :accent="isUsable ? 'neutral' : 'danger'"
        :busy
        :aria-label="uiStore.isSmall ? t('query-builder:label') : undefined"
        :placeholder="t('query-builder:placeholder')"
        enterkeyhint="search"
        clearable
        @keydown.enter="handleEnterKey($event)"
      />
    </div>

    <VtsQueryBuilderButton
      :root-group
      :small="uiStore.isSmallOrMedium"
      :disabled="!isUsable"
      @confirm="confirmQueryBuilder($event)"
      @cancel="resetFilter()"
    />
  </div>
</template>

<script setup lang="ts">
import VtsQueryBuilderButton from '@core/components/query-builder/VtsQueryBuilderButton.vue'
import UiInput from '@core/components/ui/input/UiInput.vue'
import type { QueryBuilderSchema } from '@core/packages/query-builder/types.ts'
import { useQueryBuilder } from '@core/packages/query-builder/use-query-builder.ts'
import { useUiStore } from '@core/stores/ui.store.ts'
import { useId } from 'vue'
import { useI18n } from 'vue-i18n'

const { schema } = defineProps<{
  schema: QueryBuilderSchema
  busy?: boolean
}>()

const emit = defineEmits<{
  search: []
}>()

const filter = defineModel<string>({ required: true })

const { t } = useI18n()

const uiStore = useUiStore()

const id = useId()

const { rootGroup, isUsable, resetFilter } = useQueryBuilder(filter, () => schema)

function confirmQueryBuilder(editedFilter: string) {
  filter.value = editedFilter
  emit('search')
}

function handleEnterKey(event: KeyboardEvent) {
  // Ignore Enter when it confirms an IME composition
  if (event.isComposing || event.keyCode === 229) {
    return
  }

  event.preventDefault()
  emit('search')
}
</script>

<style lang="postcss" scoped>
.vts-query-builder {
  display: flex;
  align-items: center;
  gap: 1.6rem;

  @media (--small-or-medium) {
    gap: 1rem;

    .label {
      display: none;
    }
  }

  .label {
    color: var(--color-neutral-txt-secondary);
  }

  .input-container {
    flex: 1;
    min-width: 0;
  }
}
</style>
