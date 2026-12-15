<template>
  <UiDrawer @confirm="handleConfirm()" @dismiss="emit('cancel')">
    <template #title>{{ t('action:edit-vm') }}</template>

    <template #content>
      <div class="vm-edit-drawer">
        <UiTitle>{{ t('general-information') }}</UiTitle>
        <VtsRequiredHint />
        <div class="row">
          <FormTextInput v-bind="nameInputBindings" class="name" />
          <div class="description">
            <FormTextarea v-bind="descriptionInputBindings" />
          </div>
          <FormTagSelect v-bind="tagsInputBindings" :suggestions="tagSuggestions" class="tags" />
        </div>
      </div>
    </template>

    <template #buttons>
      <VtsOverlayCancelButton @click="emit('cancel')" />
      <VtsOverlayConfirmButton>
        {{ t('action:save') }}
      </VtsOverlayConfirmButton>
    </template>
  </UiDrawer>
</template>

<script lang="ts" setup>
import { useVmTagSuggestions } from '@/modules/vm/composables/use-vm-tag-suggestions.composable.ts'
import { useEditVmForm } from '@/modules/vm/form/use-edit-vm-form.ts'
import type { EditVmPayload } from '@/modules/vm/jobs/xo-vm-edit.job.ts'
import type { FrontXoVm } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import FormTagSelect from '@/shared/components/form/FormTagSelect.vue'
import FormTextarea from '@/shared/components/form/FormTextarea.vue'
import FormTextInput from '@/shared/components/form/FormTextInput.vue'
import VtsOverlayCancelButton from '@core/components/overlay/VtsOverlayCancelButton.vue'
import VtsOverlayConfirmButton from '@core/components/overlay/VtsOverlayConfirmButton.vue'
import VtsRequiredHint from '@core/components/required-hint/VtsRequiredHint.vue'
import UiDrawer from '@core/components/ui/drawer/UiDrawer.vue'
import UiTitle from '@core/components/ui/title/UiTitle.vue'
import { useI18n } from 'vue-i18n'

const { vm } = defineProps<{ vm: FrontXoVm }>()

const emit = defineEmits<{
  confirm: [payload: EditVmPayload]
  cancel: []
}>()

const { t } = useI18n()

const { nameInputBindings, descriptionInputBindings, tagsInputBindings, validateAndBuildPayload } = useEditVmForm(vm)

const { tagSuggestions } = useVmTagSuggestions()

async function handleConfirm() {
  const payload = await validateAndBuildPayload()

  if (payload !== undefined) {
    emit('confirm', payload)
  }
}
</script>

<style lang="postcss" scoped>
.vm-edit-drawer {
  display: flex;
  flex-direction: column;
  gap: 2.4rem;

  .row {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    grid-template-areas: 'name' 'description' 'tags';
    align-items: start;
    gap: 2.4rem;

    @media (--medium-or-large) {
      grid-template-columns: repeat(2, minmax(0, 1fr));
      grid-template-areas:
        'name description'
        'tags description';
      max-width: 88rem;
    }

    .name {
      grid-area: name;
    }

    .description {
      grid-area: description;
    }

    .tags {
      grid-area: tags;
    }
  }
}
</style>
