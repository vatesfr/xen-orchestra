<!-- v7 -->
<template>
  <div class="ui-textarea" :class="className">
    <UiLabel v-if="slots.default" :accent="labelAccent" :required :href :for="id">
      <slot />
    </UiLabel>
    <div class="field">
      <textarea v-bind="attrs" :id ref="textarea" v-model="model" :disabled class="textarea typo-body-regular" />
      <VtsIcon v-if="isSuccessIconVisible" class="success-icon" name="status:success-circle" size="medium" />
    </div>
    <UiCharacterLimit v-if="maxCharacters" :count="model.trim().length" :max="maxCharacters" />
    <UiInfo v-if="slots.info" accent="info">
      <slot name="info" />
    </UiInfo>
    <UiInfo v-if="isExceedingMaxCharacters" accent="danger">
      {{ t('field:exceeds-max-characters', { max: maxCharacters }) }}
    </UiInfo>
    <UiInfo v-if="slots.message && accent !== 'neutral'" :accent>
      <slot name="message" />
    </UiInfo>
    <UiInfo v-if="slots.disabledReason || disabledReason !== undefined" accent="locked">
      <slot name="disabledReason">{{ disabledReason }}</slot>
    </UiInfo>
  </div>
</template>

<script lang="ts" setup>
import VtsIcon from '@core/components/icon/VtsIcon.vue'
import UiCharacterLimit from '@core/components/ui/character-limit/UiCharacterLimit.vue'
import UiInfo from '@core/components/ui/info/UiInfo.vue'
import UiLabel, { type LabelAccent } from '@core/components/ui/label/UiLabel.vue'
import { toVariants } from '@core/utils/to-variants.util.ts'
import { useFocus } from '@vueuse/core'
import { computed, useAttrs, useId, useTemplateRef } from 'vue'
import { useI18n } from 'vue-i18n'

defineOptions({
  inheritAttrs: false,
})

const {
  accent,
  maxCharacters,
  id = useId(),
  disabled,
} = defineProps<{
  accent: 'neutral' | 'success' | 'warning' | 'danger'
  id?: string
  maxCharacters?: number
  disabled?: boolean
  href?: string
  required?: boolean
  disabledReason?: string
}>()

const model = defineModel<string>({ required: true })

const slots = defineSlots<{
  default?(): any
  info?(): any
  message?(): any
  disabledReason?(): any
}>()

const { t } = useI18n()

const attrs = useAttrs()

const textAreaElement = useTemplateRef('textarea')

const { focused } = useFocus(textAreaElement)

// WIP: To update when using VeeValidate and custom validation rules
const isExceedingMaxCharacters = computed(() =>
  maxCharacters ? !focused.value && model.value.trim().length > maxCharacters : false
)

const resolvedAccent = computed(() => (isExceedingMaxCharacters.value ? 'danger' : accent))

const className = computed(() => toVariants({ accent: resolvedAccent.value }))

const labelAccent = computed<LabelAccent>(() => (accent === 'success' ? 'neutral' : accent))

const isSuccessIconVisible = computed(() => resolvedAccent.value === 'success' && !disabled)
</script>

<style lang="postcss" scoped>
.ui-textarea {
  display: flex;
  flex-direction: column;
  gap: 0.4rem;

  /* VARIANT */

  &.accent--neutral {
    --idle-color: var(--color-neutral-txt-secondary);
    --hover-color: var(--color-brand-txt-hover);
    --active-color: var(--color-brand-txt-active);
    --selected-color: var(--color-brand-txt-base);
  }

  &.accent--success {
    --idle-color: var(--color-success-txt-base);
    --hover-color: var(--color-success-txt-hover);
    --active-color: var(--color-success-txt-active);
    --selected-color: var(--color-success-txt-base);
  }

  &.accent--warning {
    --idle-color: var(--color-warning-txt-base);
    --hover-color: var(--color-warning-txt-hover);
    --active-color: var(--color-warning-txt-active);
    --selected-color: var(--color-warning-txt-base);
  }

  &.accent--danger {
    --idle-color: var(--color-danger-txt-base);
    --hover-color: var(--color-danger-txt-hover);
    --active-color: var(--color-danger-txt-active);
    --selected-color: var(--color-danger-txt-base);
  }

  .field {
    position: relative;
  }

  /* Centered on the first line: 0.8rem of padding + (2.4rem of a line - 1.6rem of the icon) / 2 */
  .success-icon {
    position: absolute;
    inset-block-start: 1.2rem;
    inset-inline-end: 1.6rem;
    pointer-events: none;
  }

  .textarea {
    border-radius: 0.4rem;
    border-width: 0.1rem;
    border-style: solid;
    border-color: var(--idle-color);
    background-color: var(--color-neutral-background-primary);
    height: 8rem;
    outline: none;
    padding: 0.8rem 1.6rem;
    width: 100%;

    &:hover {
      border-color: var(--hover-color);
    }

    &:active {
      border-color: var(--active-color);
    }

    &:disabled {
      border-color: var(--color-neutral-txt-secondary);
      background-color: var(--color-neutral-background-disabled);
    }

    &:focus {
      border-color: var(--selected-color);
      border-width: 0.2rem;
      padding: 0.7rem 1.5rem;
    }
  }

  /* The text wraps before the icon */
  &.accent--success .textarea {
    padding-inline-end: 4.8rem;

    &:focus {
      padding-inline-end: 4.7rem;
    }
  }
}
</style>
