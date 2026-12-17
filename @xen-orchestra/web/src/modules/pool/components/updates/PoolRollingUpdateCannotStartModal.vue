<template>
  <VtsErrorModal
    :title="t('rolling-update:cannot-start-title')"
    class="pool-rolling-update-cannot-start-modal"
    @close="emit('close')"
  >
    <template #content>
      <div class="container">
        <p class="typo-body-regular">{{ t('rolling-update:cannot-start-message') }}</p>
        <ul class="checks">
          <li v-for="check in blockingChecks" :key="check.id">
            <PoolUpdatesCheck :check :pool />
          </li>
        </ul>
      </div>
    </template>
  </VtsErrorModal>
</template>

<script lang="ts" setup>
import PoolUpdatesCheck from '@/modules/pool/components/updates/PoolUpdatesCheck.vue'
import type { FrontXoPool } from '@/modules/pool/remote-resources/use-xo-pool-collection.ts'
import VtsErrorModal from '@core/components/modal/VtsErrorModal.vue'
import type { PoolRollingUpdatePrecheck } from '@vates/types'
import { useI18n } from 'vue-i18n'

defineProps<{
  pool: FrontXoPool
  blockingChecks: PoolRollingUpdatePrecheck[]
}>()

const emit = defineEmits<{
  close: []
}>()

const { t } = useI18n()
</script>

<style lang="postcss" scoped>
.pool-rolling-update-cannot-start-modal {
  &:deep(.modal) {
    max-width: min(95vw, 80rem);
  }

  &:deep(.main) {
    overflow: hidden;
  }

  &:deep(.main > .content) {
    display: flex;
    flex-direction: column;
    min-height: 0;
  }

  .container {
    display: flex;
    flex-direction: column;
    gap: 1.6rem;
    min-height: 0;
  }

  .checks {
    display: flex;
    flex-direction: column;
    gap: 1.6rem;
    overflow-y: auto;
  }
}
</style>
