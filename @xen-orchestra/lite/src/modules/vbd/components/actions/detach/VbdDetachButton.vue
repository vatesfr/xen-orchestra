<template>
  <VtsActionButton
    :hint="detachVbdsErrorMessage"
    variant="tertiary"
    accent="brand"
    icon="action:detach"
    :disabled="!canDetachVbds"
    :busy="isDetachingVbds"
    @click="detachVbds()"
  >
    {{ t('action:detach') }}
  </VtsActionButton>
</template>

<script lang="ts" setup>
import type { XenApiVbd } from '@/libs/xen-api/xen-api.types.ts'
import { useVbdDetach } from '@/modules/vbd/composables/use-vbd-detach.composable.ts'
import VtsActionButton from '@core/components/action-button/VtsActionButton.vue'
import { useI18n } from 'vue-i18n'

const { vbd } = defineProps<{
  vbd: XenApiVbd
}>()

const { t } = useI18n()

const { detachVbds, canDetachVbds, isDetachingVbds, detachVbdsErrorMessage } = useVbdDetach(() => [vbd])
</script>
