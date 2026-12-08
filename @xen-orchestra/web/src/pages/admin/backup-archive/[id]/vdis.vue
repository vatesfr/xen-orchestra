<template>
  <div class="vdis">
    <UiCard class="container">
      <UiTitle>{{ t('vdis') }}</UiTitle>
      <VtsStateHero format="table" type="no-data" size="small">
        {{ t('no-data') }}
      </VtsStateHero>
    </UiCard>
  </div>
</template>

<script setup lang="ts">
import type { FrontXoBackupArchive } from '@/modules/backup-archive/types/xo-backup-archive.type.ts'
import VtsStateHero from '@core/components/state-hero/VtsStateHero.vue'
import UiCard from '@core/components/ui/card/UiCard.vue'
import UiTitle from '@core/components/ui/title/UiTitle.vue'
import { useI18n } from 'vue-i18n'

defineProps<{ backupArchive: FrontXoBackupArchive }>()

const { t } = useI18n()
</script>

<style lang="postcss" scoped>
.vdis {
  flex: 1;
  min-height: 0;
  overflow-y: auto;

  .container {
    height: fit-content;
    margin: 0.8rem;
  }
}
</style>
