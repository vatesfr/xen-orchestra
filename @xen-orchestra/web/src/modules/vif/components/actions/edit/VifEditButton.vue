<template>
  <VtsActionButton
    :hint="editVifErrorMessage"
    variant="tertiary"
    accent="brand"
    icon="action:edit"
    :disabled="!canEditVif"
    :busy="isEditingVif"
    :restricted="isEditVifRestricted"
    @click="editVif()"
  >
    {{ t('action:edit') }}
  </VtsActionButton>
</template>

<script lang="ts" setup>
import { useVifEdit } from '@/modules/vif/composables/use-vif-edit.composable.ts'
import type { FrontXoVif } from '@/modules/vif/remote-resources/use-xo-vif-collection.ts'
import VtsActionButton from '@core/components/action-button/VtsActionButton.vue'
import { useI18n } from 'vue-i18n'

const { vif } = defineProps<{
  vif: FrontXoVif
}>()

const { t } = useI18n()

const { editVif, canEditVif, isEditingVif, editVifErrorMessage, isEditVifRestricted } = useVifEdit(() => vif)
</script>
