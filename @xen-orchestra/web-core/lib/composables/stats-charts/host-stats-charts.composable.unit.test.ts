import { useHostStatsCharts } from '@core/composables/stats-charts/host-stats-charts.composable.ts'
import { t } from '@core-test/i18n.ts'
import { mountComposable } from '@core-test/mount-composable.ts'
import type { XapiHostStats } from '@vates/types/common'
import { ref } from 'vue'

const hostStats: XapiHostStats = {
  endTimestamp: 1000,
  interval: 5,
  stats: {
    cpus: { 0: [10, 20], 1: [30, 40] },
    memory: [100, 100],
    memoryFree: [60, 40],
    pifs: { rx: { 0: [1, 2], 1: [3, 4] }, tx: { 0: [5, 6] } },
    load: [0.5, 0.75],
  },
}

function mountCharts(stats: XapiHostStats | undefined, showTotals = false) {
  const totals = ref(showTotals)

  const { wrapper } = mountComposable(() => ({ charts: useHostStatsCharts(stats, totals) }))

  return { charts: () => wrapper.vm.charts, totals }
}

function getLabels(charts: ReturnType<typeof mountCharts>['charts'], id: string) {
  return charts()
    .find(chart => chart.id === id)
    ?.data.map(series => series.label)
}

it('has no chart until the stats are fetched', () => {
  expect(mountCharts(undefined).charts()).toEqual([])
})

it('shows the CPU, RAM, network and load charts', () => {
  expect(
    mountCharts(hostStats)
      .charts()
      .map(chart => chart.id)
  ).toEqual(['cpu', 'ram', 'network', 'load'])
})

it('draws one line per CPU and per PIF direction', () => {
  const { charts } = mountCharts(hostStats)

  expect(getLabels(charts, 'cpu')).toEqual([t('cpu-n', { n: 0 }), t('cpu-n', { n: 1 })])
  expect(getLabels(charts, 'network')).toEqual([
    t('series-upload', { name: 'eth0' }),
    t('series-download', { name: 'eth0' }),
    t('series-download', { name: 'eth1' }),
  ])
})

it('draws the used RAM against the total memory', () => {
  const ramChart = mountCharts(hostStats)
    .charts()
    .find(chart => chart.id === 'ram')

  expect(ramChart?.data[0].data.map(point => point.value)).toEqual([40, 60])
  expect(ramChart?.maxValue).toBe(100)
})

it('scales the CPU chart to a single CPU without the totals', () => {
  const { charts } = mountCharts(hostStats)

  expect(charts().find(chart => chart.id === 'cpu')?.maxValue).toBe(100)
})

it('adds the totals when asked: the summed CPUs, scaled to every CPU, and the summed throughput', () => {
  const { charts } = mountCharts(hostStats, true)

  const cpuChart = charts().find(chart => chart.id === 'cpu')

  const cpuTotal = cpuChart?.data.at(-1)

  expect(cpuTotal?.label).toBe(t('all'))
  expect(cpuTotal?.dashed).toBe(true)
  expect(cpuTotal?.data.map(point => point.value)).toEqual([40, 60])
  expect(cpuChart?.maxValue).toBe(200)
  expect(getLabels(charts, 'network')).toContain(t('series-download', { name: t('all') }))
})

it('removes the totals when they are turned off', () => {
  const { charts, totals } = mountCharts(hostStats, true)

  totals.value = false

  expect(getLabels(charts, 'cpu')).not.toContain(t('all'))
})

it('formats the load with 3 significant digits', () => {
  const loadChart = mountCharts(hostStats)
    .charts()
    .find(chart => chart.id === 'load')

  expect([0.5, 1.254, 12].map(value => loadChart?.valueFormatter(value))).toEqual(['0.500', '1.25', '12.0'])
})
