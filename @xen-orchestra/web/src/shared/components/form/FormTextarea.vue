<template>
  <UiTextarea v-model.trim="model" :accent>
    {{ label }}
  </UiTextarea>
</template>

<script setup lang="ts">
import UiTextarea from '@core/components/ui/text-area/UiTextarea.vue'
import { computed } from 'vue'

const { edited } = defineProps<{
  label: string
  edited?: boolean
}>()

const model = defineModel<string>({ required: true })

const accent = computed(() => (edited ? 'success' : 'neutral'))
</script>
