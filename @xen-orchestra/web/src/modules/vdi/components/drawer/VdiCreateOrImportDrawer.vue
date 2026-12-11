<template>
  <UiDrawer @confirm="handleConfirm()" @dismiss="emit('cancel')">
    <template #title>{{ t('action:create-or-import-new-vdi') }}</template>

    <template #content>
      <div class="vdi-create-or-import-form">
        <div class="form">
          <UiTitle>{{ t('general-information') }}</UiTitle>
          <VtsRequiredHint />

          <VdiSourceSelector v-model="source" :is-import-running />

          <VtsFileInput v-if="source === VDI_SOURCE.FILE" v-bind="fileBindings" />

          <div class="row">
            <VdiFormTextInput v-bind="nameInputBindings" />
            <FormTextarea v-bind="descriptionInputBindings" />
          </div>

          <div class="row">
            <VdiFormSelect v-bind="srSelectBindings">
              <template #option="{ option }">
                <VtsOption :option>
                  <span class="sr-option-content">
                    <VtsIcon v-if="option.properties.icon" :name="option.properties.icon" size="medium" />
                    {{ option.properties.label }}
                  </span>
                </VtsOption>
              </template>
            </VdiFormSelect>
            <NewVdiAllocatedSpaceInput v-if="source === VDI_SOURCE.EMPTY" v-bind="allocatedSpaceBindings" />
          </div>
        </div>

        <div v-if="hasVm && source === VDI_SOURCE.EMPTY" class="form">
          <UiTitle>{{ t('options') }}</UiTitle>
          <NewVdiOptions v-model:read-only="readOnly" v-model:bootable="bootable" :is-pv />
        </div>
      </div>
    </template>

    <template #buttons>
      <VtsOverlayCancelButton @click="emit('cancel')" />
      <VtsOverlayConfirmButton>{{ confirmLabel }}</VtsOverlayConfirmButton>
    </template>
  </UiDrawer>
</template>

<script lang="ts" setup>
import VdiFormTextInput from '@/modules/vdi/components/form/inputs/VdiFormTextInput.vue'
import NewVdiAllocatedSpaceInput from '@/modules/vdi/components/form/new/NewVdiAllocatedSpaceInput.vue'
import NewVdiOptions from '@/modules/vdi/components/form/new/NewVdiOptions.vue'
import VdiFormSelect from '@/modules/vdi/components/form/shared/VdiFormSelect.vue'
import VdiSourceSelector from '@/modules/vdi/components/form/VdiSourceSelector.vue'
import {
  type VdiCreateOrImportPayload,
  useVdiCreateOrImportForm,
} from '@/modules/vdi/form/use-vdi-create-or-import-form.ts'
import { getVdiFormTargetVm, type VdiFormTarget } from '@/modules/vdi/utils/vdi-form-target.util.ts'
import FormTextarea from '@/shared/components/form/FormTextarea.vue'
import { VDI_SOURCE } from '@/shared/constants.ts'
import VtsFileInput from '@core/components/file-input/VtsFileInput.vue'
import VtsIcon from '@core/components/icon/VtsIcon.vue'
import VtsOverlayCancelButton from '@core/components/overlay/VtsOverlayCancelButton.vue'
import VtsOverlayConfirmButton from '@core/components/overlay/VtsOverlayConfirmButton.vue'
import VtsRequiredHint from '@core/components/required-hint/VtsRequiredHint.vue'
import VtsOption from '@core/components/select/VtsOption.vue'
import UiDrawer from '@core/components/ui/drawer/UiDrawer.vue'
import UiTitle from '@core/components/ui/title/UiTitle.vue'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const { target } = defineProps<{
  target: VdiFormTarget
  isImportRunning: boolean
}>()

const emit = defineEmits<{
  confirm: [result: VdiCreateOrImportPayload]
  cancel: []
}>()

const { t } = useI18n()

const { source, srSelectBindings, nameInputBindings, descriptionInputBindings, sourceForms, validateAndBuildPayload } =
  useVdiCreateOrImportForm(() => target)

// Destructured so the template unwraps their refs
const { allocatedSpaceBindings, readOnly, bootable, isPv } = sourceForms.empty

const { fileBindings } = sourceForms.file

// The options set how the VDI is attached to its VM: without a VM, it stays unattached
const hasVm = computed(() => getVdiFormTargetVm(target) !== undefined)

// Every source but Empty imports existing content
const confirmLabel = computed(() => (source.value === VDI_SOURCE.EMPTY ? t('action:create') : t('action:import')))

async function handleConfirm() {
  const payload = await validateAndBuildPayload()

  if (payload !== undefined) {
    emit('confirm', payload)
  }
}
</script>

<style lang="postcss" scoped>
.vdi-create-or-import-form {
  display: flex;
  flex-direction: column;
  gap: 4rem;

  .form {
    display: flex;
    flex-direction: column;
    gap: 2.4rem;
  }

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
    }
  }
}

.sr-option-content {
  display: inline-flex;
  align-items: center;
  gap: 0.8rem;
}
</style>
