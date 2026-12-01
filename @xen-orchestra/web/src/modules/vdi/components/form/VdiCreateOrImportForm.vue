<template>
  <div class="vdi-create-or-import-form">
    <div class="new-form">
      <UiTitle>{{ t('general-information') }}</UiTitle>
      <VtsRequiredHint />

      <VdiSourceSelector v-model="source" />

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
        <NewVdiAllocatedSpaceInput v-bind="sourceForms.empty.allocatedSpaceBindings.value" />
      </div>
    </div>

    <div class="new-form">
      <UiTitle>{{ t('options') }}</UiTitle>
      <UiCheckbox v-model="sourceForms.empty.readOnly.value" accent="brand">
        {{ t('read-only') }}
      </UiCheckbox>
      <div>
        <UiCheckbox
          v-model="sourceForms.empty.bootable.value"
          accent="brand"
          :disabled="!sourceForms.empty.isPv.value"
          :disabled-reason="!sourceForms.empty.isPv.value ? t('pv-vms-only') : undefined"
        >
          {{ t('bootable') }}
        </UiCheckbox>
      </div>
    </div>
  </div>
</template>

<script lang="ts" setup>
import VdiFormTextInput from '@/modules/vdi/components/form/inputs/VdiFormTextInput.vue'
import NewVdiAllocatedSpaceInput from '@/modules/vdi/components/form/new/NewVdiAllocatedSpaceInput.vue'
import VdiFormSelect from '@/modules/vdi/components/form/shared/VdiFormSelect.vue'
import VdiSourceSelector from '@/modules/vdi/components/form/VdiSourceSelector.vue'
import { useVdiCreateOrImportForm } from '@/modules/vdi/form/use-vdi-create-or-import-form.ts'
import type { FrontXoVm } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import FormTextarea from '@/shared/components/form/FormTextarea.vue'
import VtsIcon from '@core/components/icon/VtsIcon.vue'
import VtsRequiredHint from '@core/components/required-hint/VtsRequiredHint.vue'
import VtsOption from '@core/components/select/VtsOption.vue'
import UiCheckbox from '@core/components/ui/checkbox/UiCheckbox.vue'
import UiTitle from '@core/components/ui/title/UiTitle.vue'
import { useI18n } from 'vue-i18n'

const { vm } = defineProps<{
  vm: FrontXoVm
}>()

const { t } = useI18n()

const { source, srSelectBindings, nameInputBindings, descriptionInputBindings, sourceForms, validateAndBuildPayload } =
  useVdiCreateOrImportForm(() => vm)

defineExpose({
  validate: validateAndBuildPayload,
})
</script>

<style lang="postcss" scoped>
.vdi-create-or-import-form {
  display: flex;
  flex-direction: column;
  gap: 4rem;

  .new-form {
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
