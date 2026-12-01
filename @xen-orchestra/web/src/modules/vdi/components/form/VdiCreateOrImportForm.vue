<template>
  <div class="vdi-create-or-import-form">
    <div class="new-form">
      <UiTitle>{{ t('general-information') }}</UiTitle>
      <VtsRequiredHint />

      <VdiSourceSelector v-model="source" :is-import-running />

      <ImportVdiFileInput
        v-if="source === VDI_SOURCE.FILE"
        v-bind="fileBindings"
        :file
        :accept="IMPORT_VDI_ACCEPTED_FILE_TYPE"
        @select="selectFile"
        @reject="rejectFile()"
        @remove="removeFile()"
      />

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

    <div class="new-form">
      <UiTitle>{{ t('options') }}</UiTitle>
      <NewVdiOptions
        v-if="source === VDI_SOURCE.EMPTY"
        v-model:read-only="readOnly"
        v-model:bootable="bootable"
        :is-pv
      />
      <ImportVdiOptions v-else />
    </div>
  </div>
</template>

<script lang="ts" setup>
import ImportVdiFileInput from '@/modules/vdi/components/form/import/ImportVdiFileInput.vue'
import ImportVdiOptions from '@/modules/vdi/components/form/import/ImportVdiOptions.vue'
import VdiFormTextInput from '@/modules/vdi/components/form/inputs/VdiFormTextInput.vue'
import NewVdiAllocatedSpaceInput from '@/modules/vdi/components/form/new/NewVdiAllocatedSpaceInput.vue'
import NewVdiOptions from '@/modules/vdi/components/form/new/NewVdiOptions.vue'
import VdiFormSelect from '@/modules/vdi/components/form/shared/VdiFormSelect.vue'
import VdiSourceSelector from '@/modules/vdi/components/form/VdiSourceSelector.vue'
import { IMPORT_VDI_ACCEPTED_FILE_TYPE } from '@/modules/vdi/form/import/use-import-vdi-file-form.ts'
import { useVdiCreateOrImportForm } from '@/modules/vdi/form/use-vdi-create-or-import-form.ts'
import type { FrontXoVm } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import FormTextarea from '@/shared/components/form/FormTextarea.vue'
import { VDI_SOURCE } from '@/shared/constants.ts'
import VtsIcon from '@core/components/icon/VtsIcon.vue'
import VtsRequiredHint from '@core/components/required-hint/VtsRequiredHint.vue'
import VtsOption from '@core/components/select/VtsOption.vue'
import UiTitle from '@core/components/ui/title/UiTitle.vue'
import { useI18n } from 'vue-i18n'

const { vm } = defineProps<{
  vm: FrontXoVm
  isImportRunning: boolean
}>()

const { t } = useI18n()

const { source, srSelectBindings, nameInputBindings, descriptionInputBindings, sourceForms, validateAndBuildPayload } =
  useVdiCreateOrImportForm(() => vm)

// Destructured so the template unwraps their refs
const { allocatedSpaceBindings, readOnly, bootable, isPv } = sourceForms.empty

const { file, fileBindings, selectFile, rejectFile, removeFile } = sourceForms.file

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
