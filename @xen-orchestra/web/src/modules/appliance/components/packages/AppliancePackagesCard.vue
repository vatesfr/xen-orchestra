<template>
  <UiCard>
    <UiTitle>{{ t('appliance:packages') }}</UiTitle>
    <VtsTable :state :pagination-bindings>
      <thead>
        <tr>
          <HeadCells />
        </tr>
      </thead>
      <tbody>
        <VtsRow v-for="appliancePackage of paginatedPackages" :key="appliancePackage.name">
          <BodyCells :item="appliancePackage" />
        </VtsRow>
      </tbody>
    </VtsTable>
  </UiCard>
</template>

<script lang="ts" setup>
import type { AppliancePackage } from '@/modules/appliance/types/appliance-package.type.ts'
import VtsRow from '@core/components/table/VtsRow.vue'
import VtsTable from '@core/components/table/VtsTable.vue'
import UiCard from '@core/components/ui/card/UiCard.vue'
import UiTitle from '@core/components/ui/title/UiTitle.vue'
import { usePagination } from '@core/composables/pagination.composable.ts'
import { useTableState } from '@core/composables/table-state.composable.ts'
import { useAppliancePackageColumns } from '@core/tables/column-sets/appliance-package-columns.ts'
import { useI18n } from 'vue-i18n'

const { packages, busy, error } = defineProps<{
  packages: AppliancePackage[]
  busy?: boolean
  error?: boolean
}>()

const { t } = useI18n()

const { pageRecords: paginatedPackages, paginationBindings } = usePagination('appliance-packages', () => packages)

const state = useTableState({
  busy: () => busy,
  error: () => error,
  empty: () => (packages.length === 0 ? t('no-data') : false),
})

const { HeadCells, BodyCells } = useAppliancePackageColumns({
  body: (appliancePackage: AppliancePackage) => ({
    name: r => r(appliancePackage.name),
    installedVersion: r => r(appliancePackage.installedVersion ?? ''),
    availableVersion: r => r(appliancePackage.availableVersion ?? ''),
  }),
})
</script>
