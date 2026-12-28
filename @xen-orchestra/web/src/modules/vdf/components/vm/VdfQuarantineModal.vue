<template>
  <UiModal
    :accent="release ? 'info' : 'danger'"
    :icon="release ? 'fa:lock-open' : 'fa:lock'"
    @confirm="emit('confirm')"
    @dismiss="emit('cancel')"
  >
    <template #title>
      <I18nT :keypath="release ? 'firewall:vm:release:title' : 'firewall:vm:quarantine:title'" scope="global" tag="div">
        <template #vm>
          <strong>{{
            targets.length === 1 ? targets[0].name : t('firewall:vm:quarantine:count', { n: targets.length })
          }}</strong>
        </template>
      </I18nT>
    </template>
    <template #content>
      <div class="vdf-quarantine-modal">
        <ul class="targets">
          <li v-for="target in targets" :key="target.id">
            {{ t('firewall:vm:quarantine:target', { vm: target.name, pool: target.pool }) }}
            <span v-if="target.lock">{{ target.lock }}</span>
          </li>
        </ul>
        <template v-if="release">{{ t('firewall:vm:release:message') }}</template>
        <template v-else>
          <p>{{ t('firewall:vm:quarantine:message') }}</p>
          <UiAlert accent="warning">{{ t('firewall:vm:quarantine:xo-warning') }}</UiAlert>
        </template>
        <p>{{ t('firewall:vm:quarantine:enforcement') }}</p>
      </div>
    </template>
    <template #buttons>
      <VtsOverlayCancelButton @click="emit('cancel')">{{ t('action:go-back') }}</VtsOverlayCancelButton>
      <VtsOverlayConfirmButton>
        {{ release ? t('firewall:vm:release') : t('firewall:vm:quarantine') }}
      </VtsOverlayConfirmButton>
    </template>
  </UiModal>
</template>

<script lang="ts" setup>
import VtsOverlayCancelButton from '@core/components/overlay/VtsOverlayCancelButton.vue'
import VtsOverlayConfirmButton from '@core/components/overlay/VtsOverlayConfirmButton.vue'
import UiAlert from '@core/components/ui/alert/UiAlert.vue'
import UiModal from '@core/components/ui/modal/UiModal.vue'
import { I18nT, useI18n } from 'vue-i18n'

defineProps<{
  targets: { id: string; name: string; pool: string; lock?: string }[]
  release?: boolean
}>()

const emit = defineEmits<{
  confirm: []
  cancel: []
}>()

const { t } = useI18n()
</script>

<style lang="postcss" scoped>
.vdf-quarantine-modal {
  display: flex;
  flex-direction: column;
  gap: 1.6rem;
  max-width: 56rem;
  text-align: start;
}
.targets {
  overflow: auto;
  max-height: 24vh;
  overflow-wrap: anywhere;
}
</style>
