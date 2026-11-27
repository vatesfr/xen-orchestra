<template>
  <VtsHeadBarActions v-slot="{ isInline }" :actions="QUICK_ACTIONS">
    <ApplianceCheckUpdatesButton v-if="isInline['check-updates']" />
    <ApplianceRestartXoServerButton v-if="isInline['restart-xo-server']" />
    <VtsActionsMenu
      v-if="!isInline['check-updates'] || !isInline['restart-xo-server']"
      :label="t('more-actions')"
      size="medium"
      no-section-title
    >
      <ApplianceCheckUpdatesButton v-if="!isInline['check-updates']" />
      <ApplianceRestartXoServerButton v-if="!isInline['restart-xo-server']" />
    </VtsActionsMenu>
  </VtsHeadBarActions>
</template>

<script lang="ts" setup>
import ApplianceCheckUpdatesButton from '@/modules/appliance/components/actions/check-updates/ApplianceCheckUpdatesButton.vue'
import ApplianceRestartXoServerButton from '@/modules/appliance/components/actions/restart-xo-server/ApplianceRestartXoServerButton.vue'
import VtsHeadBarActions from '@core/components/head-bar/VtsHeadBarActions.vue'
import VtsActionsMenu from '@core/components/menu/VtsActionsMenu.vue'
import { useI18n } from 'vue-i18n'

type ApplianceQuickAction = 'check-updates' | 'restart-xo-server'

const QUICK_ACTIONS: ApplianceQuickAction[] = ['check-updates', 'restart-xo-server']

const { t } = useI18n()
</script>
