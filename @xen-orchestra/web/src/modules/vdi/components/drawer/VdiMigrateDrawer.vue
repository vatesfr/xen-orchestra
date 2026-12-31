<template>
  <UiDrawer class="vdi-migrate-drawer" @confirm="handleConfirm()" @dismiss="emit('cancel')">
    <template #title>
      {{ t('action:migrate-vdi-on-sr') }}
    </template>

    <template #content>
      <div class="content">
        <UiTitle>{{ t('general-information') }}</UiTitle>
        <VdiFormSelect v-bind="srSelectBindings">
          <template #option="{ option }">
            <VtsOption :option>
              <span class="select-option">
                <VtsIcon v-if="option.properties.icon" :name="option.properties.icon" size="medium" />
                {{ option.properties.label }}
              </span>
            </VtsOption>
          </template>
        </VdiFormSelect>
      </div>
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
import VdiFormSelect from '@/modules/vdi/components/form/shared/VdiFormSelect.vue'
import { useVdiMigrateForm } from '@/modules/vdi/form/migrate/use-vdi-migrate-form.ts'
import type { FrontXoVdi } from '@/modules/vdi/remote-resources/use-xo-vdi-collection.ts'
import VtsIcon from '@core/components/icon/VtsIcon.vue'
import VtsOverlayCancelButton from '@core/components/overlay/VtsOverlayCancelButton.vue'
import VtsOverlayConfirmButton from '@core/components/overlay/VtsOverlayConfirmButton.vue'
import VtsOption from '@core/components/select/VtsOption.vue'
import UiDrawer from '@core/components/ui/drawer/UiDrawer.vue'
import UiTitle from '@core/components/ui/title/UiTitle.vue'
import { IK_OVERLAY_ACCENT } from '@core/utils/injection-keys.util.ts'
import { computed, provide } from 'vue'
import { useI18n } from 'vue-i18n'

const { vdi } = defineProps<{
  vdi: FrontXoVdi
}>()

const emit = defineEmits<{
  confirm: [srId: string]
  cancel: []
}>()

const { t } = useI18n()

const { srSelectBindings, requiresForceMigrate, validateAndGetSrId } = useVdiMigrateForm(() => vdi)

async function handleConfirm() {
  const srId = await validateAndGetSrId()

  if (srId !== undefined) {
    emit('confirm', srId)
  }
}

provide(
  IK_OVERLAY_ACCENT,
  computed(() => (requiresForceMigrate.value ? 'warning' : 'info'))
)
</script>

<style lang="postcss" scoped>
.vdi-migrate-drawer {
  .content {
    display: flex;
    flex-direction: column;
    gap: 2.4rem;
    text-align: left;
  }

  .select-option {
    display: inline-flex;
    align-items: center;
    gap: 0.8rem;
  }
}
</style>
