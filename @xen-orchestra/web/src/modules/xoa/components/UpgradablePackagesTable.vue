<template>
  <!-- no count while the list is loading or failed: 0 would read as "nothing to install" -->
  <UiTitle>
    {{ busy || error ? t('os-updates:available-packages') : t('patches:n-available', packages.length) }}
  </UiTitle>

  <div class="filters">
    <VtsQueryBuilder v-bind="searchBindings" :schema />
    <UiToggle v-model="securityOnly">{{ t('os-updates:security-only') }}</UiToggle>
  </div>

  <VtsTable :state :pagination-bindings :selection-bindings>
    <thead>
      <tr>
        <HeadCells />
      </tr>
    </thead>
    <tbody>
      <VtsRow v-for="upgradablePackage of paginatedPackages" :key="upgradablePackage.name">
        <BodyCells :item="upgradablePackage" />
      </VtsRow>
    </tbody>
  </VtsTable>
</template>

<script setup lang="ts">
import VtsQueryBuilder from '@core/components/query-builder/VtsQueryBuilder.vue'
import VtsRow from '@core/components/table/VtsRow.vue'
import VtsTable from '@core/components/table/VtsTable.vue'
import UiTitle from '@core/components/ui/title/UiTitle.vue'
import UiToggle from '@core/components/ui/toggle/UiToggle.vue'
import { usePagination } from '@core/composables/pagination.composable.ts'
import { useTableSelection } from '@core/composables/table-selection.composable.ts'
import { useTableState } from '@core/composables/table-state.composable.ts'
import { useQueryBuilderSchema } from '@core/packages/query-builder/schema/use-query-builder-schema.ts'
import { useQueryBuilderFilter } from '@core/packages/query-builder/use-query-builder-filter.ts'
import { useUpgradablePackageColumns } from '@core/tables/column-sets/upgradable-package-columns.ts'
import { useStringSchema } from '@core/utils/query-builder/use-string-schema.ts'
import type { UpgradablePackage } from '@vates/types'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'

const { packages, busy, error } = defineProps<{
  packages: UpgradablePackage[]
  busy: boolean
  error: boolean
}>()

// the packages checked in the table, kept across filters and pages
const selectedPackageNames = defineModel<string[]>('selectedPackageNames', { required: true })

const { t } = useI18n()

const securityOnly = ref(false)

const { items: searchedPackages, searchBindings } = useQueryBuilderFilter('upgradable-packages', () => packages)

const filteredPackages = computed(() =>
  securityOnly.value ? searchedPackages.value.filter(pkg => pkg.isSecurityUpdate) : searchedPackages.value
)

const { pageRecords: paginatedPackages, paginationBindings } = usePagination('upgradable-packages', filteredPackages)

const { pageSelectionModel, isSelected, toggleSelection, selectionBindings } = useTableSelection({
  items: () => packages,
  filteredItems: filteredPackages,
  pageItems: paginatedPackages,
  getItemId: pkg => pkg.name,
  selectedIds: selectedPackageNames,
})

const schema = useQueryBuilderSchema<UpgradablePackage>({
  '': useStringSchema(t('any-property')),
  name: useStringSchema(t('name')),
  description: useStringSchema(t('description')),
  release: useStringSchema(t('release')),
})

const state = useTableState({
  busy: () => busy,
  error: () => error,
  empty: () => {
    if (packages.length === 0) {
      return { type: 'all-done', message: t('patches-up-to-date') }
    }
    return filteredPackages.value.length === 0 ? { type: 'no-result' } : false
  },
})

const { HeadCells, BodyCells } = useUpgradablePackageColumns({
  head: () => ({
    checkbox: r => r(pageSelectionModel),
  }),
  body: (upgradablePackage: UpgradablePackage) => ({
    checkbox: r =>
      r({
        selected: isSelected(upgradablePackage.name),
        onToggle: () => toggleSelection(upgradablePackage.name),
      }),
    name: r => r(upgradablePackage.name),
    currentVersion: r => r(upgradablePackage.installedVersion),
    newVersion: r => r(upgradablePackage.version),
    release: r =>
      upgradablePackage.isSecurityUpdate ? r(t('security'), 'danger') : r(upgradablePackage.release, 'neutral'),
    description: r => r(upgradablePackage.description),
  }),
})
</script>

<style scoped lang="postcss">
.filters {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1.6rem;
  flex-wrap: wrap;
}
</style>
