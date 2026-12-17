<template>
  <VtsActionButton
    variant="tertiary"
    accent="danger"
    :busy="isDeletingVms"
    :disabled="isDisabled"
    icon="fa:trash"
    :hint="deleteVmsErrorMessage"
    @click="deleteVms()"
  >
    {{ t('action:delete') }}
  </VtsActionButton>
</template>

<script lang="ts" setup>
import type { XenApiVm } from '@/libs/xen-api/xen-api.types.ts'
import { useVmDelete } from '@/modules/vm/composables/vm-delete.composable.ts'
import VtsActionButton from '@core/components/action-button/VtsActionButton.vue'
import { useDisabled } from '@core/composables/disabled.composable.ts'
import { useI18n } from 'vue-i18n'

const { vm } = defineProps<{
  vm: XenApiVm
}>()

const { t } = useI18n()

const { deleteVms, canDeleteVms, isDeletingVms, deleteVmsErrorMessage } = useVmDelete(() => [vm])

const isDisabled = useDisabled(() => !canDeleteVms.value && !isDeletingVms.value)
</script>
