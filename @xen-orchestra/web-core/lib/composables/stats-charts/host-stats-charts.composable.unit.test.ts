import { useHostStatsCharts } from '@core/composables/stats-charts/host-stats-charts.composable.ts'
import type { StatsChartViews } from '@core/types/stats-chart.ts'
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

function mountCharts(stats: XapiHostStats | undefined, initialViews: StatsChartViews = {}) {
  const views = ref(initialViews)

  const { wrapper } = mountComposable(() => ({ charts: useHostStatsCharts(stats, views) }))

  return { charts: () => wrapper.vm.charts, views }
}

function getChart(charts: ReturnType<typeof mountCharts>['charts'], id: string) {
  return charts().find(chart => chart.id === id)
}

function getLabels(charts: ReturnType<typeof mountCharts>['charts'], id: string) {
  return getChart(charts, id)?.data.map(series => series.label)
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

it('averages the CPUs by default, on a 100% scale', () => {
  const { charts } = mountCharts(hostStats)

  const cpuChart = getChart(charts, 'cpu')

  expect(cpuChart?.data.map(({ label, data }) => ({ label, values: data.map(point => point.value) }))).toEqual([
    { label: t('average-of-n-cpus', 2), values: [20, 30] },
  ])
  expect(cpuChart?.maxValue).toBe(100)
})

it('draws one line per CPU in the detailed view, still on a 100% scale', () => {
  const { charts } = mountCharts(hostStats, { cpu: 'detailed' })

  expect(getLabels(charts, 'cpu')).toEqual([t('cpu-n', { n: 0 }), t('cpu-n', { n: 1 })])
  expect(getChart(charts, 'cpu')?.maxValue).toBe(100)
})

it('sums the throughput of every interface by default', () => {
  const { charts } = mountCharts(hostStats)

  expect(
    getChart(charts, 'network')?.data.map(({ label, data }) => ({ label, values: data.map(point => point.value) }))
  ).toEqual([
    { label: t('series-total-all-interfaces', { direction: t('network-download') }), values: [4, 6] },
    { label: t('series-total-all-interfaces', { direction: t('network-upload') }), values: [5, 6] },
  ])
})

it('draws the directions of each interface one after the other in the detailed view', () => {
  const { charts } = mountCharts(hostStats, { network: 'detailed' })

  expect(getLabels(charts, 'network')).toEqual([
    t('series-detail', { name: 'eth0', direction: t('network-download') }),
    t('series-detail', { name: 'eth0', direction: t('network-upload') }),
    t('series-detail', { name: 'eth1', direction: t('network-download') }),
  ])
})

it('switches the view of a single chart', () => {
  const { charts, views } = mountCharts(hostStats)

  views.value = { cpu: 'detailed' }

  expect(getLabels(charts, 'cpu')).toHaveLength(2)
  expect(getLabels(charts, 'network')).toHaveLength(2)
})

it('keeps the other charts as they are when the view of one chart changes', () => {
  const { charts, views } = mountCharts(hostStats)

  const [cpuChart, ramChart, networkChart, loadChart] = charts()

  views.value = { network: 'detailed' }

  expect(charts()[0]).toBe(cpuChart)
  expect(charts()[1]).toBe(ramChart)
  expect(charts()[2]).not.toBe(networkChart)
  expect(charts()[3]).toBe(loadChart)
})

it('offers to switch the CPU and network charts only', () => {
  const { charts } = mountCharts(hostStats)

  expect(
    charts()
      .filter(chart => chart.viewLabels !== undefined)
      .map(chart => chart.id)
  ).toEqual(['cpu', 'network'])
  expect(getChart(charts, 'cpu')?.viewLabels).toEqual({ aggregated: t('average'), detailed: t('per-cpu') })
})

it('draws the used RAM against the total memory', () => {
  const { charts } = mountCharts(hostStats)

  const ramChart = getChart(charts, 'ram')

  expect(ramChart?.data[0].data.map(point => point.value)).toEqual([40, 60])
  expect(ramChart?.maxValue).toBe(100)
})

it('formats the load with 3 significant digits', () => {
  const loadChart = getChart(mountCharts(hostStats).charts, 'load')

  expect([0.5, 1.254, 12].map(value => loadChart?.valueFormatter(value))).toEqual(['0.500', '1.25', '12.0'])
})
