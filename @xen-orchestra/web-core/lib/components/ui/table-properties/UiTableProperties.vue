<!-- v4 -->
<template>
  <div :aria-labelledby="titleId" :class="{ mobile }" class="ui-table-properties" role="dialog" tabindex="-1">
    <div class="header">
      <template v-if="mobile">
        <UiButtonIcon
          :aria-label="t('action:close')"
          :target-scale="2"
          accent="brand"
          icon="fa:angle-left"
          size="small"
          @click="emit('close')"
        />
        <span :id="titleId" class="title typo-h6">{{ t('properties') }}</span>
        <UiButton accent="brand" size="small" variant="tertiary" @click="emit('close')">{{ t('done') }}</UiButton>
      </template>
      <template v-else>
        <span :id="titleId" class="title typo-h5">{{ t('properties') }}</span>
        <UiButtonIcon
          :aria-label="t('action:close')"
          accent="brand"
          icon="fa:xmark"
          size="small"
          @click="emit('close')"
        />
      </template>
    </div>
    <div class="actions">
      <UiButton :disabled="areAllVisible" accent="brand" size="small" variant="tertiary" @click="emit('showAll')">
        {{ t('action:see-all') }}
      </UiButton>
      <UiButton :disabled="areAllHidden" accent="brand" size="small" variant="tertiary" @click="emit('hideAll')">
        {{ t('action:hide-all') }}
      </UiButton>
    </div>
    <ul class="list">
      <li v-for="property of properties" :key="property.id" class="item">
        <UiCheckbox
          :id="getCheckboxId(property)"
          :disabled="property.disabled"
          :model-value="property.visible"
          accent="brand"
          @update:model-value="emit('toggle', property.id, !property.visible)"
        />
        <label
          v-tooltip
          :class="{ disabled: property.disabled }"
          :for="getCheckboxId(property)"
          class="label typo-body-bold-small text-ellipsis"
        >
          {{ property.label }}
        </label>
      </li>
    </ul>
  </div>
</template>

<script lang="ts" setup>
import UiButton from '@core/components/ui/button/UiButton.vue'
import UiButtonIcon from '@core/components/ui/button-icon/UiButtonIcon.vue'
import UiCheckbox from '@core/components/ui/checkbox/UiCheckbox.vue'
import { vTooltip } from '@core/directives/tooltip.directive.ts'
import { computed, useId } from 'vue'
import { useI18n } from 'vue-i18n'

export type TableProperty = {
  id: string
  label: string
  visible: boolean
  disabled?: boolean
}

const { properties } = defineProps<{
  properties: TableProperty[]
  mobile?: boolean
}>()

const emit = defineEmits<{
  toggle: [id: string, visible: boolean]
  showAll: []
  hideAll: []
  close: []
}>()

const { t } = useI18n()

const titleId = useId()

const checkboxIdPrefix = useId()

const editableProperties = computed(() => properties.filter(property => !property.disabled))

const areAllVisible = computed(() => editableProperties.value.every(property => property.visible))

const areAllHidden = computed(() => editableProperties.value.every(property => !property.visible))

function getCheckboxId(property: TableProperty) {
  return `${checkboxIdPrefix}-${property.id}`
}
</script>

<style lang="postcss" scoped>
.ui-table-properties {
  display: flex;
  flex-direction: column;
  inline-size: 30.5rem;
  border: 0.1rem solid var(--color-neutral-border);
  border-radius: 0.4rem;
  background-color: var(--color-neutral-background-primary);
  overflow: hidden;

  &:focus {
    outline: none;
  }

  .header {
    display: flex;
    align-items: center;
    gap: 0.8rem;
    padding: 1.6rem;
  }

  .title {
    flex: 1;
    color: var(--color-brand-txt-base);
  }

  .actions {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: 0.8rem;
    padding: 0.4rem 1.6rem;
    background-color: var(--color-neutral-background-secondary);
  }

  .list {
    overflow: auto;
  }

  .item {
    display: flex;
    align-items: center;
    gap: 0.8rem;
    padding-inline: 1.6rem;
  }

  .label {
    flex: 1;
    min-width: 0;
    padding-block: 1.2rem;
    color: var(--color-neutral-txt-primary);
    cursor: pointer;

    &.disabled {
      color: var(--color-neutral-txt-secondary);
      cursor: not-allowed;
    }
  }

  &.mobile {
    inline-size: auto;
    border: none;
    border-radius: 0;

    .header {
      padding: 0.4rem 1.6rem;
      border-block-end: 0.1rem solid var(--color-neutral-border);
    }

    .title {
      color: var(--color-neutral-txt-primary);
    }

    .actions {
      padding-block: 1.6rem 0.4rem;
    }

    .item {
      border-block-end: 0.1rem solid var(--color-neutral-border);
    }

    .label {
      padding-block: 1.5rem;
    }
  }
}
</style>
