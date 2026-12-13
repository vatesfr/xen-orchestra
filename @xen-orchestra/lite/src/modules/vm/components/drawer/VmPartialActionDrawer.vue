<template>
  <UiDrawer class="vm-partial-action-drawer" @confirm="emit('confirm')" @dismiss="emit('cancel')">
    <template #title>
      {{ title }}
    </template>

    <template #content>
      <div class="partial-action">
        <div class="summary">
          <p v-for="line of summary" :key="line" class="typo-body-bold">{{ line }}</p>
        </div>
        <p v-if="info !== undefined" class="info">{{ info }}</p>
        <div class="table-container">
          <TabList>
            <UiTabItem v-bind="tabs.actionable.bindings">{{ actionableLabel }}</UiTabItem>
            <UiTabItem v-bind="tabs.blocked.bindings">{{ blockedLabel }}</UiTabItem>
          </TabList>
          <VmPartialActionTable :key="currentTab" class="table" :vms="displayedVms" :get-reason="getDisplayedReason" />
        </div>
        <p class="info">{{ t('are-you-sure-to-continue') }}</p>
      </div>
    </template>

    <template #buttons>
      <VtsOverlayCancelButton @click="emit('cancel')" />
      <VtsOverlayConfirmButton>
        {{ confirmLabel }}
      </VtsOverlayConfirmButton>
    </template>
  </UiDrawer>
</template>

<script lang="ts" setup>
import type { XenApiVm } from '@/libs/xen-api/xen-api.types.ts'
import VmPartialActionTable from '@/modules/vm/components/drawer/VmPartialActionTable.vue'
import VtsOverlayCancelButton from '@core/components/overlay/VtsOverlayCancelButton.vue'
import VtsOverlayConfirmButton from '@core/components/overlay/VtsOverlayConfirmButton.vue'
import TabList from '@core/components/tab-list/TabList.vue'
import UiDrawer from '@core/components/ui/drawer/UiDrawer.vue'
import UiTabItem from '@core/components/ui/tab-item/UiTabItem.vue'
import { useTabList } from '@core/composables/tab-list.composable.ts'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'

type PartialActionTab = 'actionable' | 'blocked'

const { actionableVms, blockedVms, getBlockedReason } = defineProps<{
  title: string
  summary: string[]
  info?: string
  actionableVms: XenApiVm[]
  blockedVms: XenApiVm[]
  actionableLabel: string
  blockedLabel: string
  confirmLabel: string
  getBlockedReason?: (vm: XenApiVm) => string | undefined
}>()

const emit = defineEmits<{
  confirm: []
  cancel: []
}>()

const { t } = useI18n()

const { currentTab, tabs } = useTabList<PartialActionTab>(['actionable', 'blocked'], ref('actionable'))

const isBlockedTab = computed(() => currentTab.value === 'blocked')

const displayedVms = computed(() => (isBlockedTab.value ? blockedVms : actionableVms))

const getDisplayedReason = computed(() => (isBlockedTab.value ? getBlockedReason : undefined))
</script>

<style lang="postcss" scoped>
.vm-partial-action-drawer {
  .partial-action,
  .summary {
    display: flex;
    flex-direction: column;
  }

  .partial-action {
    gap: 2.4rem;
  }

  .summary {
    gap: 0.8rem;
  }

  .table-container {
    background-color: var(--color-neutral-background-primary);
  }

  .table {
    padding: 0.8rem;
  }

  .info {
    color: var(--color-neutral-txt-secondary);
  }
}
</style>
