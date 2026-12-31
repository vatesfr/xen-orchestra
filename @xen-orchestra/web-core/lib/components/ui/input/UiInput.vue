<!-- v10 -->
<template>
  <div :class="toVariants({ accent, disabled, selected })" class="ui-input" @click.self="focus()">
    <span v-if="slots.prefix || prefix" class="prefix">
      <slot name="prefix">
        {{ prefix }}
      </slot>
    </span>
    <span v-if="readonly" class="typo-body-regular input text-ellipsis">
      <input ref="inputRef" class="readonly-input" readonly type="text" />
      <span v-if="isPlaceholderVisible" class="placeholder">{{ attrs.placeholder }}</span>
      <template v-else>{{ modelValue }}</template>
    </span>
    <input
      v-else
      :id="wrapperController?.id ?? id"
      ref="inputRef"
      :value="inputValue"
      :disabled
      :required
      :type
      :aria-busy="busy || undefined"
      :aria-describedby="wrapperController?.describedBy"
      :aria-invalid="wrapperController?.invalid || undefined"
      class="typo-body-regular input text-ellipsis"
      v-bind="attrs"
      @input="event => handleInput(event)"
    />
    <UiLoader v-if="busy" class="loader" />
    <UiButtonIcon
      v-if="isClearButtonVisible"
      size="small"
      icon="action:close-cancel-clear"
      accent="brand"
      @click="clear()"
    />
    <VtsIcon v-if="isSuccessIconVisible" name="status:success-circle" size="medium" />
    <slot v-if="slots['right-icon'] || rightIcon" name="right-icon">
      <VtsIcon :name="rightIcon" size="medium" class="right-icon" />
    </slot>
    <span v-if="slots.suffix || suffix" class="suffix">
      <slot name="suffix">
        {{ suffix }}
      </slot>
    </span>
  </div>
</template>

<script lang="ts" setup>
import VtsIcon from '@core/components/icon/VtsIcon.vue'
import UiButtonIcon from '@core/components/ui/button-icon/UiButtonIcon.vue'
import UiLoader from '@core/components/ui/loader/UiLoader.vue'
import {
  INPUT_WRAPPER_ACCENTS,
  useInputWrapperController,
} from '@core/composables/input-wrapper-controller.composable.ts'
import type { IconName } from '@core/icons'
import { toVariants } from '@core/utils/to-variants.util.ts'
import { computed, ref, useAttrs } from 'vue'

export type InputAccent = (typeof INPUT_WRAPPER_ACCENTS)[number]

export type InputType = 'text' | 'number' | 'password' | 'search'

defineOptions({
  inheritAttrs: false,
})
const {
  accent: rawAccent,
  required,
  disabled,
  id,
  detached,
  busy,
  readonly,
  clearable,
  type,
} = defineProps<{
  accent: InputAccent
  id?: string
  required?: boolean
  disabled?: boolean
  selected?: boolean
  readonly?: boolean
  detached?: boolean
  type?: InputType
  rightIcon?: IconName
  clearable?: boolean
  busy?: boolean
  prefix?: string
  suffix?: string
}>()

const emit = defineEmits<{
  clear: []
}>()

const modelValue = defineModel<string | number | undefined>({ required: true })

const slots = defineSlots<{
  'right-icon'?(): any
  prefix?(): any
  suffix?(): any
}>()

// Giving `NaN` to the input would erase the invalid text the user typed
const inputValue = computed(() => (Number.isNaN(modelValue.value) ? undefined : modelValue.value))

function getNumber(input: HTMLInputElement) {
  // The browser gives an empty value for text that is not a number: `NaN` lets the form rules reject it
  if (input.validity.badInput) {
    return NaN
  }

  return input.value === '' ? undefined : input.valueAsNumber
}

function handleInput(event: Event) {
  const input = event.target as HTMLInputElement

  modelValue.value = type === 'number' ? getNumber(input) : input.value
}

const attrs = useAttrs()

const inputRef = ref<HTMLInputElement>()

const { wrapperController, accent } = useInputWrapperController({
  accent: () => rawAccent,
  accents: INPUT_WRAPPER_ACCENTS,
  required: () => required,
  detached,
})

// A readonly input renders its value as text: the placeholder attribute of an input would not show
const isPlaceholderVisible = computed(
  () => (modelValue.value === undefined || modelValue.value === '') && Boolean(attrs.placeholder)
)

const isClearButtonVisible = computed(() => clearable && !disabled && !readonly && Boolean(modelValue.value))

const isSuccessIconVisible = computed(() => accent.value === 'success' && !disabled && !busy && !readonly)

function focus() {
  inputRef.value?.focus()
}

function clear() {
  modelValue.value = ''
  emit('clear')
  focus()
}

defineExpose({ focus })
</script>

<style lang="postcss" scoped>
.ui-input {
  --padding-inline: 1.6rem;

  display: flex;
  align-items: center;
  gap: 1.6rem;
  border-radius: 0.4rem;
  border-width: 0.1rem;
  border-style: solid;
  background-color: var(--color-neutral-background-primary);
  color: var(--color-neutral-txt-primary);
  height: 4rem;
  width: 100%;
  text-align: left;
  padding-inline: var(--padding-inline);

  .right-icon,
  :slotted(.right-icon),
  .loader {
    pointer-events: none;
    color: var(--color-brand-txt-base);
  }

  .loader {
    flex-shrink: 0;
  }

  .prefix,
  .suffix {
    display: flex;
    align-items: center;
    justify-content: center;
    align-self: stretch;
    background-color: var(--color-neutral-background-secondary);
    padding: 0.8rem 1.6rem;
    color: var(--color-neutral-txt-secondary);
  }

  .prefix {
    border-end-start-radius: 0.4rem;
    border-start-start-radius: 0.4rem;
    border-inline-end: 0.1rem solid var(--color-neutral-txt-secondary);
    margin-inline-start: calc(-1 * var(--padding-inline));
  }

  .suffix {
    border-end-end-radius: 0.4rem;
    border-start-end-radius: 0.4rem;
    border-inline-start: 0.1rem solid var(--color-neutral-txt-secondary);
    margin-inline-end: calc(-1 * var(--padding-inline));
  }

  &.disabled .right-icon,
  &.disabled :slotted(.right-icon) {
    color: var(--color-neutral-txt-secondary);
  }

  .readonly-input {
    border: none;
    width: 0;
    padding: 0;
    outline: none;
  }

  .input {
    background-color: transparent;
    border: none;
    outline: none;
    flex: 1;

    &::placeholder,
    .placeholder {
      color: var(--color-neutral-txt-secondary);
    }

    &::-webkit-search-cancel-button {
      -webkit-appearance: none;
    }
  }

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

  border-color: var(--idle-color);

  &:hover {
    border-color: var(--hover-color);
  }

  &:has(input:active) {
    border-color: var(--active-color);
  }

  &.disabled {
    border-color: var(--color-neutral-txt-secondary);
    background-color: var(--color-neutral-background-disabled);
  }

  &:focus-within,
  &.selected {
    --padding-inline: 1.5rem;

    border-color: var(--selected-color);
    border-width: 0.2rem;
  }
}
</style>
