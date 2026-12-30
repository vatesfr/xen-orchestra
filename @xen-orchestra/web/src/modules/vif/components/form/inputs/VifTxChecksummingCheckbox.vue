<template>
  <UiCheckbox v-model="model" accent="brand" :disabled :disabled-reason="disabledReason">
    {{ t('check-summing') }}
  </UiCheckbox>
</template>

<script lang="ts" setup>
import UiCheckbox from '@core/components/ui/checkbox/UiCheckbox.vue'
import { useI18n } from 'vue-i18n'

defineProps<{
  disabled?: boolean
  disabledReason?: string
}>()

const model = defineModel<boolean>({ required: true })

const { t } = useI18n()
</script>
