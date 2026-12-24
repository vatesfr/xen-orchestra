<template>
  <VtsActionButton
    :hint="moveManagementErrorMessage"
    variant="tertiary"
    accent="brand"
    :disabled="!canMoveManagement"
    :busy="isMovingManagement"
    :restricted="isMoveManagementRestricted"
    @click="openMoveManagementModal()"
  >
    <VtsIcon
      v-if="!isMovingManagement"
      :name="canMoveManagement ? 'status:primary-circle' : 'status:primary-circle-disabled'"
      size="medium"
    />
    {{ t('action:move-pif-management') }}
  </VtsActionButton>
</template>

<script lang="ts" setup>
import { usePifMoveManagementModal } from '@/modules/pif/composables/use-pif-move-management-modal.composable.ts'
import type { FrontXoPif } from '@/modules/pif/remote-resources/use-xo-pif-collection.ts'
import VtsActionButton from '@core/components/action-button/VtsActionButton.vue'
import VtsIcon from '@core/components/icon/VtsIcon.vue'
import { useI18n } from 'vue-i18n'

const { pif } = defineProps<{
  pif: FrontXoPif
}>()

const { t } = useI18n()

const {
  openModal: openMoveManagementModal,
  canRun: canMoveManagement,
  isRunning: isMovingManagement,
  errorMessage: moveManagementErrorMessage,
  isRestricted: isMoveManagementRestricted,
} = usePifMoveManagementModal(() => pif)
</script>
