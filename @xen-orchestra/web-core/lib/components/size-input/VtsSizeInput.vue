<template>
  <VtsInputWrapper :label :message="messages" :disabled-reason wrap-message class="vts-size-input">
    <VtsInputGroup>
      <UiInput
        v-model.number="typedValue"
        accent="neutral"
        type="number"
        min="0"
        :required
        :disabled
        :suffix="singleUnitLabel"
      />
      <VtsSelect
        v-if="singleUnitLabel === undefined"
        :id="unitSelectId"
        accent="neutral"
        detached
        class="unit-select"
      />
    </VtsInputGroup>
  </VtsInputWrapper>
</template>

<script lang="ts" setup>
import VtsInputGroup from '@core/components/input-group/VtsInputGroup.vue'
import type { InputWrapperMessage } from '@core/components/input-wrapper/VtsInputWrapper.vue'
import VtsInputWrapper from '@core/components/input-wrapper/VtsInputWrapper.vue'
import VtsSelect from '@core/components/select/VtsSelect.vue'
import UiInput from '@core/components/ui/input/UiInput.vue'
import { useFormSelect } from '@core/packages/form-select'
import { mergeInputWrapperMessages } from '@core/utils/input-wrapper-message.util.ts'
import { bytesToSize, SIZE_UNITS, type SizeUnit, type SizeUnits, sizeToBytes } from '@core/utils/size.util.ts'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

const {
  units = SIZE_UNITS,
  disabled,
  info,
  warning,
  error,
} = defineProps<{
  label: string
  units?: SizeUnits
  required?: boolean
  disabled?: boolean
  disabledReason?: string
  error?: InputWrapperMessage
  warning?: InputWrapperMessage
  info?: string
}>()

const bytes = defineModel<number | undefined>()

const { t } = useI18n()

const unitLabels = computed<Record<SizeUnit, string>>(() => ({
  MiB: t('bytes:mi'),
  GiB: t('bytes:gi'),
  TiB: t('bytes:ti'),
}))

const messages = computed(() => mergeInputWrapperMessages(info, warning, error))

// The field keeps what the user typed: only `bytes` is the source of truth for the form
const fieldValue = ref<number | string>()

const getDefaultUnit = () => (units.includes('GiB') ? 'GiB' : units[0])

const fieldUnit = ref<SizeUnit>(getDefaultUnit())

const getFieldBytes = () =>
  typeof fieldValue.value === 'number' ? sizeToBytes(fieldValue.value, fieldUnit.value) : undefined

function setBytesFromField() {
  bytes.value = getFieldBytes()
}

const typedValue = computed({
  get: () => fieldValue.value,
  set: value => {
    fieldValue.value = value
    setBytesFromField()
  },
})

const selectedUnit = computed({
  get: () => fieldUnit.value,
  set: unit => {
    // The select writes back the unit `showBytes` just set: emitting would round the parent's size
    if (unit === fieldUnit.value) {
      return
    }

    fieldUnit.value = unit
    setBytesFromField()
  },
})

const singleUnitLabel = computed(() => (units.length === 1 ? unitLabels.value[units[0]] : undefined))

const { id: unitSelectId } = useFormSelect(() => units, {
  model: selectedUnit,
  option: {
    value: unit => unit,
    label: unit => unitLabels.value[unit],
  },
  disabled: () => disabled,
})

function showBytes(newBytes: number | undefined) {
  if (newBytes === undefined) {
    fieldValue.value = undefined
    fieldUnit.value = getDefaultUnit()

    return
  }

  const { value, unit } = bytesToSize(newBytes, units)
  fieldValue.value = value
  fieldUnit.value = unit
}

watch(
  bytes,
  newBytes => {
    // The echo of what the user typed matches the field: reformatting it would undo their unit choice
    if (newBytes !== getFieldBytes()) {
      showBytes(newBytes)
    }
  },
  { immediate: true }
)

watch(
  () => units,
  () => {
    if (units.includes(fieldUnit.value)) {
      return
    }

    fieldUnit.value = getDefaultUnit()
    showBytes(bytes.value)
  }
)
</script>

<style lang="postcss" scoped>
.vts-size-input {
  .unit-select {
    flex: none;
    width: 10rem;
  }
}
</style>
