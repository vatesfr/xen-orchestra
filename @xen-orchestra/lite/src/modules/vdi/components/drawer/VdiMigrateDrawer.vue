<template>
  <UiDrawer @confirm="handleConfirm()" @dismiss="emit('cancel')">
    <template #title>{{ t('action:migrate-vdi-on-sr') }}</template>

    <template #content>
      <VdiFormSelect v-bind="srSelectBindings" :warning="srWarning" />
    </template>

    <template #buttons>
      <VtsOverlayCancelButton @click="emit('cancel')" />
      <VtsOverlayConfirmButton>
        {{ requiresForceMigrate ? t('action:force-migrate-on-sr') : t('action:migrate-vdi-on-sr') }}
      </VtsOverlayConfirmButton>
    </template>
  </UiDrawer>
</template>

<script lang="ts" setup>
import type { XenApiSr, XenApiVdi } from '@/libs/xen-api/xen-api.types.ts'
import VdiFormSelect from '@/modules/vdi/components/form/VdiFormSelect.vue'
import { useVdiMigrateForm } from '@/modules/vdi/form/migrate/use-vdi-migrate-form.ts'
import VtsOverlayCancelButton from '@core/components/overlay/VtsOverlayCancelButton.vue'
import VtsOverlayConfirmButton from '@core/components/overlay/VtsOverlayConfirmButton.vue'
import UiDrawer from '@core/components/ui/drawer/UiDrawer.vue'
import { IK_OVERLAY_ACCENT } from '@core/utils/injection-keys.util.ts'
import { computed, provide } from 'vue'
import { useI18n } from 'vue-i18n'

const { vdi } = defineProps<{
  vdi: XenApiVdi
}>()

const emit = defineEmits<{
  confirm: [sr: XenApiSr]
  cancel: []
}>()

const { t } = useI18n()

const { srSelectBindings, srWarning, requiresForceMigrate, validateAndGetSr } = useVdiMigrateForm(() => vdi)

async function handleConfirm() {
  const sr = await validateAndGetSr()

  if (sr !== undefined) {
    emit('confirm', sr)
  }
}

provide(
  IK_OVERLAY_ACCENT,
  computed(() => (requiresForceMigrate.value ? 'warning' : 'info'))
)
</script>
