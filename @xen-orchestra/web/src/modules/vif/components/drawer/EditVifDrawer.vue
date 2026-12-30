<template>
  <UiDrawer class="edit-vif-drawer" @confirm="handleConfirm()" @dismiss="emit('cancel')">
    <template #title>{{ t('edit-vif') }}</template>

    <template #content>
      <UiTitle>{{ t('configuration') }}</UiTitle>
      <VtsRequiredHint class="required-hint" />
      <VtsStateHero v-if="!areNetworksReady" format="panel" type="busy" size="medium" />
      <EditVifForm v-else ref="form" :vif />
    </template>

    <template #buttons>
      <VtsOverlayCancelButton @click="emit('cancel')" />
      <VtsOverlayConfirmButton>{{ t('action:save') }}</VtsOverlayConfirmButton>
    </template>
  </UiDrawer>
</template>

<script lang="ts" setup>
import { useXoNetworkCollection } from '@/modules/network/remote-resources/use-xo-network-collection.ts'
import EditVifForm from '@/modules/vif/components/form/edit/EditVifForm.vue'
import type { EditVifPayload } from '@/modules/vif/jobs/xo-vif-edit.job.ts'
import type { FrontXoVif } from '@/modules/vif/remote-resources/use-xo-vif-collection.ts'
import VtsOverlayCancelButton from '@core/components/overlay/VtsOverlayCancelButton.vue'
import VtsOverlayConfirmButton from '@core/components/overlay/VtsOverlayConfirmButton.vue'
import VtsRequiredHint from '@core/components/required-hint/VtsRequiredHint.vue'
import VtsStateHero from '@core/components/state-hero/VtsStateHero.vue'
import UiDrawer from '@core/components/ui/drawer/UiDrawer.vue'
import UiTitle from '@core/components/ui/title/UiTitle.vue'
import { useTemplateRef } from 'vue'
import { useI18n } from 'vue-i18n'

defineProps<{
  vif: FrontXoVif
}>()

const emit = defineEmits<{
  confirm: [payload: EditVifPayload]
  cancel: []
}>()

const { t } = useI18n()

const { areNetworksReady } = useXoNetworkCollection()

const form = useTemplateRef('form')

async function handleConfirm() {
  const payload = await form.value?.validate()

  if (payload !== undefined) {
    emit('confirm', payload)
  }
}
</script>

<style lang="postcss" scoped>
.edit-vif-drawer {
  .required-hint {
    margin-block: 2.4rem;
  }
}
</style>
