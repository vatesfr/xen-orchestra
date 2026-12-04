<template>
  <UiDrawer class="vm-partial-migration-drawer" @confirm="emit('confirm')" @dismiss="emit('cancel')">
    <template #title>
      {{ t('partial-migration') }}
    </template>

    <template #content>
      <div class="partial-migration">
        <div class="summary">
          <p class="typo-body-bold">{{ t('n-vms-cannot-be-migrated', { n: nonMigratableVms.length }) }}</p>
          <p class="typo-body-bold">
            {{ t('only-n-of-total-vms-will-be-migrated', { n: migratableVms.length, total: totalCount }) }}
          </p>
        </div>
        <div class="tables">
          <TabList>
            <UiTabItem v-bind="tabs.migratable.bindings">{{ t('migratable-vms') }}</UiTabItem>
            <UiTabItem v-bind="tabs.blocked.bindings">{{ t('non-migratable-vms') }}</UiTabItem>
          </TabList>
          <VmPartialMigrationTable
            :key="currentTab"
            class="table"
            :vms="displayedVms"
            :with-reason="currentTab === 'blocked'"
          />
        </div>
        <p class="info">{{ t('are-you-sure-to-continue') }}</p>
      </div>
    </template>

    <template #buttons>
      <VtsOverlayCancelButton @click="emit('cancel')" />
      <VtsOverlayConfirmButton>
        {{ t('action:migrate-n-vms', { n: migratableVms.length }) }}
      </VtsOverlayConfirmButton>
    </template>
  </UiDrawer>
</template>

<script lang="ts" setup>
import type { XenApiVm } from '@/libs/xen-api/xen-api.types.ts'
import VmPartialMigrationTable from '@/modules/vm/components/drawer/VmPartialMigrationTable.vue'
import VtsOverlayCancelButton from '@core/components/overlay/VtsOverlayCancelButton.vue'
import VtsOverlayConfirmButton from '@core/components/overlay/VtsOverlayConfirmButton.vue'
import TabList from '@core/components/tab-list/TabList.vue'
import UiDrawer from '@core/components/ui/drawer/UiDrawer.vue'
import UiTabItem from '@core/components/ui/tab-item/UiTabItem.vue'
import { useTabList } from '@core/composables/tab-list.composable.ts'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'

type PartialMigrationTab = 'migratable' | 'blocked'

const { migratableVms, nonMigratableVms } = defineProps<{
  migratableVms: XenApiVm[]
  nonMigratableVms: XenApiVm[]
}>()

const emit = defineEmits<{
  confirm: []
  cancel: []
}>()

const { t } = useI18n()

const { currentTab, tabs } = useTabList<PartialMigrationTab>(['migratable', 'blocked'], ref('migratable'))

const totalCount = computed(() => migratableVms.length + nonMigratableVms.length)

const displayedVms = computed(() => (currentTab.value === 'blocked' ? nonMigratableVms : migratableVms))
</script>

<style lang="postcss" scoped>
.vm-partial-migration-drawer {
  .partial-migration,
  .summary {
    display: flex;
    flex-direction: column;
  }

  .partial-migration {
    gap: 2.4rem;
  }

  .summary {
    gap: 0.8rem;
  }

  .tables {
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
