<template>
  <UiTitle>{{ t('plugins') }}</UiTitle>
  <VtsQueryBuilder v-bind="searchBindings" :schema />

  <VtsTable :state :pagination-bindings sticky="right">
    <thead>
      <tr>
        <HeadCells />
      </tr>
    </thead>
    <VtsTableBody v-slot="{ item: plugin }" :items="paginatedPlugins" :get-item-id="plugin => plugin.id">
      <VtsRow :selected="selectedPluginId === plugin.id">
        <BodyCells :item="plugin" />
      </VtsRow>
    </VtsTableBody>
  </VtsTable>
</template>

<script setup lang="ts">
import { useXoPluginActions } from '@/modules/plugin/composables/use-xo-plugin-actions.composable.ts'
import type { FrontXoPlugin } from '@/modules/plugin/remote-resources/use-xo-plugin-collection.ts'
import { getPluginDescription, getPluginRoute, isPluginLoaded } from '@/modules/plugin/utils/xo-plugin.util.ts'
import VtsQueryBuilder from '@core/components/query-builder/VtsQueryBuilder.vue'
import VtsRow from '@core/components/table/VtsRow.vue'
import VtsTable from '@core/components/table/VtsTable.vue'
import VtsTableBody from '@core/components/table/VtsTableBody.vue'
import UiTitle from '@core/components/ui/title/UiTitle.vue'
import { usePagination } from '@core/composables/pagination.composable.ts'
import { useRouteQuery } from '@core/composables/route-query.composable.ts'
import { useTableState } from '@core/composables/table-state.composable.ts'
import { useQueryBuilderSchema } from '@core/packages/query-builder/schema/use-query-builder-schema.ts'
import { useQueryBuilderFilter } from '@core/packages/query-builder/use-query-builder-filter.ts'
import { useTableColumnVisibility, useTableSort } from '@core/packages/table'
import { usePluginColumns } from '@core/tables/column-sets/plugin-columns.ts'
import { useBooleanSchema } from '@core/utils/query-builder/use-boolean-schema.ts'
import { useStringSchema } from '@core/utils/query-builder/use-string-schema.ts'
import { getStatusSortValue } from '@core/utils/status-sort-value.util.ts'
import { useI18n } from 'vue-i18n'

const { plugins, busy, error } = defineProps<{
  plugins: FrontXoPlugin[]
  busy: boolean
  error: boolean
}>()

const { t } = useI18n()

const { items: filteredPlugins, searchBindings } = useQueryBuilderFilter('plugins', () => plugins)

// the recursive JSON schemas cannot be walked by the query builder types
const schema = useQueryBuilderSchema<Omit<FrontXoPlugin, 'configurationSchema' | 'testSchema'>>({
  '': useStringSchema(t('any-property')),
  name: useStringSchema(t('name')),
  description: useStringSchema(t('description')),
  loaded: useBooleanSchema(t('loaded'), { true: t('enabled'), false: t('disabled') }),
  autoload: useBooleanSchema(t('load-at-startup'), { true: t('enabled'), false: t('disabled') }),
})

const selectedPluginId = useRouteQuery('id')

const state = useTableState({
  busy: () => busy,
  error: () => error,
  empty: () =>
    plugins.length === 0 ? t('no-plugin-detected') : filteredPlugins.value.length === 0 ? { type: 'no-result' } : false,
})

const pluginColumnVisibility = useTableColumnVisibility('plugins')

const pluginSort = useTableSort({
  sortBy: {
    plugin: (plugin: FrontXoPlugin) => plugin.name,
    version: (plugin: FrontXoPlugin) => plugin.version,
    description: (plugin: FrontXoPlugin) => getPluginDescription(plugin),
    loaded: (plugin: FrontXoPlugin) => getStatusSortValue(isPluginLoaded(plugin)),
    autoload: (plugin: FrontXoPlugin) => getStatusSortValue(plugin.autoload),
  },
  defaultSort: { columnId: 'plugin', direction: 'asc' },
  queryParam: 'plugins.sort',
  columnVisibility: pluginColumnVisibility,
})

const { pageRecords: paginatedPlugins, paginationBindings } = usePagination('plugins', filteredPlugins, {
  sort: pluginSort,
})

const { HeadCells, BodyCells } = usePluginColumns({
  columnVisibility: pluginColumnVisibility,
  body: (plugin: FrontXoPlugin) => {
    const { configureAction, loadAction, moreActions } = useXoPluginActions(() => plugin)

    return {
      plugin: r =>
        r({
          label: plugin.name,
          to: getPluginRoute(plugin.id),
          icon: 'object:plugin',
        }),
      version: r => r(plugin.version ?? ''),
      description: r => r(getPluginDescription(plugin) ?? ''),
      loaded: r => r(isPluginLoaded(plugin)),
      autoload: r => r(plugin.autoload),
      actions: r =>
        r({
          onClick: () => (selectedPluginId.value = plugin.id),
          actions: [configureAction.value, loadAction.value, ...moreActions.value],
        }),
    }
  },
  sort: pluginSort,
})
</script>
