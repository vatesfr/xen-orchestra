<template>
  <VtsForm class="new-bonded-network-form" @submit="onSubmit()">
    <div class="row">
      <NetworkFormTextInput v-bind="poolInputBindings" />
      <NetworkFormSelect v-bind="interfaceSelectBindings" />
    </div>
    <div class="row">
      <div class="column">
        <NetworkFormTextInput v-bind="nameInputBindings" />
        <VtsNumberInput v-bind="mtuInputBindings" />
      </div>
      <NewNetworkDescriptionTextarea v-bind="descriptionInputBindings" />
    </div>
    <NetworkFormSelect v-bind="bondModeSelectBindings" class="bond-mode" />
    <NewNetworkNbdRadio class="nbd" v-bind="nbdRadioBindings" />
    <NewNetworkButtonsSection :cancel-to :submit-label :submit-accent />
  </VtsForm>
</template>

<script lang="ts" setup>
import NetworkFormSelect from '@/modules/network/components/form/new/inputs/NetworkFormSelect.vue'
import NetworkFormTextInput from '@/modules/network/components/form/new/inputs/NetworkFormTextInput.vue'
import NewNetworkDescriptionTextarea from '@/modules/network/components/form/new/inputs/NewNetworkDescriptionTextarea.vue'
import NewNetworkNbdRadio from '@/modules/network/components/form/new/inputs/NewNetworkNbdRadio.vue'
import NewNetworkButtonsSection from '@/modules/network/components/form/new/NewNetworkButtonsSection.vue'
import { useNewBondedNetworkForm } from '@/modules/network/form/new-bonded/use-new-bonded-network-form.ts'
import type { NewBondedNetworkPayload } from '@/modules/network/jobs/bonded-network-create.job.ts'
import VtsForm from '@core/components/form/VtsForm.vue'
import VtsNumberInput from '@core/components/number-input/VtsNumberInput.vue'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { RouteLocationRaw } from 'vue-router'

defineProps<{
  cancelTo: RouteLocationRaw
}>()

const emit = defineEmits<{
  create: [data: NewBondedNetworkPayload]
}>()

const { t } = useI18n()

const {
  poolInputBindings,
  interfaceSelectBindings,
  nameInputBindings,
  mtuInputBindings,
  descriptionInputBindings,
  nbdRadioBindings,
  bondModeSelectBindings,
  hasWarningsOnly,
  validateAndBuildPayload,
} = useNewBondedNetworkForm()

const submitAccent = computed(() => (hasWarningsOnly.value ? 'warning' : 'brand'))

const submitLabel = computed(() => (hasWarningsOnly.value ? t('action:create-anyway') : t('action:create')))

async function onSubmit() {
  const payload = await validateAndBuildPayload()

  if (payload !== undefined) {
    emit('create', payload)
  }
}
</script>

<style lang="postcss" scoped>
.new-bonded-network-form {
  .row {
    display: flex;
    align-items: start;
    flex-direction: column;
    gap: 2.4rem;

    & > * {
      width: 100%;
      min-width: 0;
    }

    @media (--medium-or-large) {
      flex-direction: row;
      gap: 8rem;
      max-width: 88rem;
    }

    &:not(:first-child) {
      margin-block-start: 2.4rem;
    }

    .column {
      display: flex;
      flex-direction: column;
      gap: 2.4rem;
    }
  }

  :has(.nbd),
  .bond-mode {
    margin-block-start: 2.4rem;
  }

  @media (--medium-or-large) {
    .bond-mode {
      max-width: 40rem;
    }
  }
}
</style>
