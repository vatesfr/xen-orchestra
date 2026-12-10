<template>
  <UiCard has-error>
    <UiCardTitle>{{ t('rolling-update') }}</UiCardTitle>
    <UiInfo accent="danger" wrap>{{ t('rolling-update:blocked') }}</UiInfo>
    <UiLogEntryViewer :content="blockedReason" :label="t('error')" size="small" accent="danger" />
    <VtsButtonGroup>
      <UiButton variant="secondary" accent="danger" size="medium" :disabled="isBusy" @click="emit('forceClose')">
        {{ t('action:force-close') }}
      </UiButton>
    </VtsButtonGroup>
  </UiCard>
</template>

<script lang="ts" setup>
import VtsButtonGroup from '@core/components/button-group/VtsButtonGroup.vue'
import UiButton from '@core/components/ui/button/UiButton.vue'
import UiCard from '@core/components/ui/card/UiCard.vue'
import UiCardTitle from '@core/components/ui/card-title/UiCardTitle.vue'
import UiInfo from '@core/components/ui/info/UiInfo.vue'
import UiLogEntryViewer from '@core/components/ui/log-entry-viewer/UiLogEntryViewer.vue'
import { useI18n } from 'vue-i18n'

defineProps<{
  blockedReason: string
  isBusy: boolean
}>()

const emit = defineEmits<{
  forceClose: []
}>()

const { t } = useI18n()
</script>
