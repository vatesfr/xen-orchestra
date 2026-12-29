<template>
  <UiTextarea v-model.trim="model" :accent :disabled :disabled-reason>
    {{ label }}
  </UiTextarea>
</template>

<script setup lang="ts">
import { getFormFieldAccent } from '@/shared/utils/form-field-accent.util.ts'
import UiTextarea from '@core/components/ui/text-area/UiTextarea.vue'
import { computed } from 'vue'

const { edited } = defineProps<{
  label: string
  edited?: boolean
  disabled?: boolean
  disabledReason?: string
}>()

const model = defineModel<string>({ required: true })

const accent = computed(() => getFormFieldAccent(edited))
</script>
