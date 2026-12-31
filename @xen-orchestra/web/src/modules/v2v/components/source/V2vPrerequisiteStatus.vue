<template>
  <UiInfo :accent="display.accent" wrap>
    {{ display.message }}
  </UiInfo>
</template>

<script lang="ts" setup>
import type { V2vPrerequisiteState } from '@/modules/v2v/utils/v2v-prerequisite.util.ts'
import UiInfo, { type InfoAccent } from '@core/components/ui/info/UiInfo.vue'
import { V2V_PLATFORM } from '@vates/types'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const { prerequisite, platform } = defineProps<{
  prerequisite: V2vPrerequisiteState
  platform: V2V_PLATFORM
}>()

const { t } = useI18n()

// Each platform names its own prerequisite: vectura for VMware, mounting SMB shares for Hyper-V
const display = computed<{ accent: InfoAccent; message: string }>(() => {
  const isHyperv = platform === V2V_PLATFORM.HYPERV

  if (prerequisite.state === 'checking') {
    return {
      accent: 'info',
      message: isHyperv ? t('v2v:hyperv:prerequisite-checking') : t('v2v:prerequisite-checking'),
    }
  }

  if (prerequisite.state === 'ok') {
    return { accent: 'success', message: isHyperv ? t('v2v:hyperv:prerequisite-ok') : t('v2v:prerequisite-ok') }
  }

  const { error } = prerequisite

  if (error === undefined) {
    return {
      accent: 'danger',
      message: isHyperv ? t('v2v:hyperv:prerequisite-error') : t('v2v:prerequisite-error'),
    }
  }

  return {
    accent: 'danger',
    message: isHyperv
      ? t('v2v:hyperv:prerequisite-error-detail', { error })
      : t('v2v:prerequisite-error-detail', { error }),
  }
})
</script>
