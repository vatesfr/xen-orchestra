<template>
  <UiPanelCard class="task-read-speed-card">
    <UiPanelCardTitle size="medium" :label="t('transfer-speed')">
      <template #description>{{ period }}</template>
    </UiPanelCardTitle>
    <VtsLinearChart compact :live="isPending" :data="chartData" :max-value :value-formatter="formatChartSpeed" />
  </UiPanelCard>
</template>

<script lang="ts" setup>
import type { FrontXoTask } from '@/modules/task/remote-resources/use-xo-task-collection.ts'
import { getSpeedSeries, type ReadSample } from '@/modules/task/utils/task-read-history.util.ts'
import { getSpeedMaxValue } from '@/shared/utils/chart-stats.util.ts'
import type { LinearChartData } from '@core/types/chart.ts'
import UiPanelCard from '@core/components/ui/panel-card/UiPanelCard.vue'
import UiPanelCardTitle from '@core/components/ui/panel-card-title/UiPanelCardTitle.vue'
import { formatChartSpeed } from '@core/utils/speed.util.ts'
import { formatTimeout } from '@core/utils/time.util.ts'
import { useNow } from '@vueuse/core'
import { computed, defineAsyncComponent } from 'vue'
import { useI18n } from 'vue-i18n'

const { task, samples } = defineProps<{
  task: FrontXoTask
  // cumulative bytes read, consolidated over the task and its subtasks
  samples: ReadSample[]
}>()

const VtsLinearChart = defineAsyncComponent(() => import('@core/components/linear-chart/VtsLinearChart.vue'))

const { t, locale } = useI18n()

const now = useNow({ interval: 1_000 })

const isPending = computed(() => task.status === 'pending')

// "Since start · 12 min" while the task runs, "Whole task · 14 min" once it has ended
const period = computed(() => {
  const end = isPending.value ? now.value.getTime() : (task.end ?? samples.at(-1)?.[0] ?? task.start)
  const duration = formatTimeout(Math.max(0, end - task.start), locale.value)

  return isPending.value ? t('since-start', { duration }) : t('whole-task', { duration })
})

const speedSeries = computed(() => getSpeedSeries(samples))

const chartData = computed<LinearChartData>(() => [{ label: t('read'), data: speedSeries.value }])

const maxValue = computed(() => getSpeedMaxValue(speedSeries.value))
</script>
