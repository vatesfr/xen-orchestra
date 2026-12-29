<template>
  <VtsTable :state>
    <thead>
      <tr>
        <HeadCells />
      </tr>
    </thead>
    <tbody>
      <VtsRow v-for="item of sortedPendingTasks" :key="item.task.uuid">
        <BodyCells :item />
      </VtsRow>
      <VtsRow v-for="item of sortedFinishedTasks" :key="item.task.uuid" class="finished">
        <BodyCells :item />
      </VtsRow>
    </tbody>
  </VtsTable>
</template>

<script lang="ts" setup>
import type { XenApiTask } from '@/libs/xen-api/xen-api.types.ts'
import { useHostStore } from '@/stores/xen-api/host.store.ts'
import { useTaskStore } from '@/stores/xen-api/task.store.ts'
import VtsRow from '@core/components/table/VtsRow.vue'
import VtsTable from '@core/components/table/VtsTable.vue'
import { useTableState } from '@core/composables/table-state.composable.ts'
import { defineColumns, useTableSort } from '@core/packages/table'
import { useDateColumn } from '@core/tables/column-definitions/date-column.ts'
import { useLinkColumn } from '@core/tables/column-definitions/link-column.ts'
import { useProgressBarColumn } from '@core/tables/column-definitions/progress-bar-column.ts'
import { useTextColumn } from '@core/tables/column-definitions/text-column.ts'
import { renderBodyCell } from '@core/tables/helpers/render-body-cell.ts'
import { parseDateTime } from '@core/utils/time.util.ts'
import { logicNot } from '@vueuse/math'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const props = defineProps<{
  pendingTasks: XenApiTask[]
  finishedTasks?: XenApiTask[]
  sortable?: boolean
}>()

const { hasError, isReady } = useTaskStore().subscribe()

const { getByOpaqueRef: getHost } = useHostStore().subscribe()

const hasTasks = computed(() => props.pendingTasks.length > 0 || (props.finishedTasks?.length ?? 0) > 0)

const state = useTableState({
  busy: logicNot(isReady),
  error: hasError,
  empty: logicNot(hasTasks),
})

// Warning: Task system will be completely revamped in the future.
// This is a temporary solution to display tasks.
// Don't move this code outside of this file.

const useTaskColumns = defineColumns(() => {
  const { t } = useI18n()

  return {
    name: useTextColumn({ headerLabel: t('name'), flexible: true }),
    host: useLinkColumn({ headerLabel: t('host') }),
    progress: useProgressBarColumn({ headerLabel: t('progress') }),
    started: useDateColumn({ headerLabel: t('started') }),
    estimatedEnd: useDateColumn({ headerLabel: t('estimated-end') }),
  }
})

type TaskItem = { task: XenApiTask; pending: boolean }

const getHostName = (task: XenApiTask) => getHost(task.resident_on)?.name_label

const getEstimatedEnd = (task: XenApiTask) => {
  const createdAt = parseDateTime(task.created)

  return createdAt + (Date.now() - createdAt) / task.progress
}

function getEnd({ task, pending }: TaskItem) {
  if (!pending) {
    return parseDateTime(task.finished)
  }

  const estimatedEnd = getEstimatedEnd(task)

  return Number.isFinite(estimatedEnd) ? estimatedEnd : NaN
}

const tableSort = useTableSort({
  sortBy: {
    name: ({ task }: TaskItem) => task.name_label,
    host: ({ task }: TaskItem) => getHostName(task),
    progress: ({ task }: TaskItem) => task.progress,
    started: ({ task }: TaskItem) => parseDateTime(task.created),
    estimatedEnd: getEnd,
  },
  defaultSort: { columnId: 'started', direction: 'desc' },
  queryParam: 'tasks.sort',
})

type TaskSortableId = Parameters<typeof tableSort.setSort>[0]

// Checked at render time so the table follows changes of the `sortable` prop
const taskSort: typeof tableSort = {
  ...tableSort,
  isSortable: (columnId): columnId is TaskSortableId => props.sortable === true && tableSort.isSortable(columnId),
  sortItems: items => (props.sortable ? tableSort.sortItems(items) : items),
}

const sortedPendingTasks = computed(() => taskSort.sortItems(props.pendingTasks.map(task => ({ task, pending: true }))))

const sortedFinishedTasks = computed(() =>
  taskSort.sortItems((props.finishedTasks ?? []).map(task => ({ task, pending: false })))
)

const { HeadCells, BodyCells } = useTaskColumns({
  columns: ['name', 'host', 'progress', 'started', 'estimatedEnd'],
  body: ({ task, pending }: TaskItem) => {
    const host = computed(() => getHost(task.resident_on))
    const createdAt = computed(() => parseDateTime(task.created))
    const finishedAt = computed(() => (pending ? undefined : parseDateTime(task.finished)))
    const estimatedEndAt = computed(() => getEstimatedEnd(task))

    return {
      name: r => r(task.name_label),
      host: r =>
        host.value ? r({ label: host.value.name_label, to: `/host/${host.value.uuid}/dashboard` }) : renderBodyCell(),
      progress: r => (pending ? r(task.progress, 1) : renderBodyCell()),
      started: r => r(createdAt.value, { relative: pending }),
      estimatedEnd: r =>
        finishedAt.value
          ? r(finishedAt.value)
          : pending && estimatedEndAt.value !== Infinity
            ? r(estimatedEndAt.value, { relative: true })
            : renderBodyCell(),
    }
  },
  sort: taskSort,
})
</script>

<style lang="postcss" scoped>
.finished {
  opacity: 0.5;
}
</style>
