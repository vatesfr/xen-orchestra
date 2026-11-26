import { type PoolHostStats, usePoolStatsCharts } from '@core/composables/stats-charts/pool-stats-charts.composable.ts'
import { t } from '@core-test/i18n.ts'
import { mountComposable } from '@core-test/mount-composable.ts'
import type { XapiHostStats } from '@vates/types/common'

function createHostStats(endTimestamp: number, stats: XapiHostStats['stats']): XapiHostStats {
  return { endTimestamp, interval: 5, stats }
}

function mountCharts(hostsStats: PoolHostStats[], showTotals = false) {
  const { wrapper } = mountComposable(() => ({ charts: usePoolStatsCharts(hostsStats, showTotals) }))

  return wrapper.vm.charts
}

function getChart(charts: ReturnType<typeof mountCharts>, id: string) {
  return charts.find(chart => chart.id === id)
}

it('has no chart without any running host', () => {
  expect(mountCharts([])).toEqual([])
})

it('draws one line per host, sorted by name', () => {
  const charts = mountCharts([
    { name: 'Host B', stats: createHostStats(1000, { load: [1] }) },
    { name: 'Host A', stats: createHostStats(1000, { load: [2] }) },
  ])

  expect(getChart(charts, 'load')?.data.map(series => series.label)).toEqual(['Host A', 'Host B'])
})

it('sums the CPUs of each host, scaled to the host with the most CPUs', () => {
  const charts = mountCharts([
    { name: 'Small host', stats: createHostStats(1000, { cpus: { 0: [100] } }) },
    { name: 'Big host', stats: createHostStats(1000, { cpus: { 0: [10], 1: [30], 2: [0] } }) },
  ])

  const cpuChart = getChart(charts, 'cpu')

  expect(cpuChart?.data.find(series => series.label === 'Big host')?.data[0].value).toBe(40)
  expect(cpuChart?.maxValue).toBe(300)
})

it('sums the CPUs of every host for the pool total, scaled to every CPU of the pool', () => {
  const charts = mountCharts(
    [
      { name: 'Small host', stats: createHostStats(1000, { cpus: { 0: [100] } }) },
      { name: 'Big host', stats: createHostStats(1000, { cpus: { 0: [10], 1: [30], 2: [0] } }) },
    ],
    true
  )

  const cpuChart = getChart(charts, 'cpu')

  const cpuTotal = cpuChart?.data.at(-1)

  expect(cpuTotal?.label).toBe(t('all'))
  expect(cpuTotal?.data[0].value).toBe(140)
  expect(cpuChart?.maxValue).toBe(400)
})

it('drops the samples a host has past the others, so that the totals cover every host', () => {
  const charts = mountCharts(
    [
      { name: 'Late host', stats: createHostStats(1000, { load: [1, 1] }) },
      { name: 'Early host', stats: createHostStats(1005, { load: [2, 2, 2] }) },
    ],
    true
  )

  const loadTotal = getChart(charts, 'load')?.data.at(-1)

  expect(loadTotal?.data).toEqual([
    { timestamp: 995_000, value: 3 },
    { timestamp: 1_000_000, value: 3 },
  ])
})

it('keeps the newest samples when a host lags behind, and shifts that host onto its own timestamps', () => {
  const charts = mountCharts([
    { name: 'Up-to-date host', stats: createHostStats(1000, { load: [1, 1, 1] }) },
    { name: 'Lagging host', stats: createHostStats(600, { load: [2, 2, 2] }) },
  ])

  const [laggingHostLoad, upToDateHostLoad] = getChart(charts, 'load')?.data ?? []

  expect(upToDateHostLoad.data.map(point => point.value)).toEqual([1, 1, 1])
  expect(upToDateHostLoad.data.at(-1)?.timestamp).toBe(1_000_000)
  expect(laggingHostLoad.data.map(point => point.value)).toEqual([null, null, null])
})

it('scales the RAM chart to the biggest host, or to the whole pool with the totals', () => {
  const hostsStats = [
    { name: 'Host A', stats: createHostStats(1000, { memory: [100], memoryFree: [50] }) },
    { name: 'Host B', stats: createHostStats(1000, { memory: [300], memoryFree: [100] }) },
  ]

  expect(getChart(mountCharts(hostsStats), 'ram')?.maxValue).toBe(300)
  expect(getChart(mountCharts(hostsStats, true), 'ram')?.maxValue).toBe(400)
})

it('draws the network of each host, or only the pool totals with the totals', () => {
  const hostsStats = [
    { name: 'Host A', stats: createHostStats(1000, { pifs: { rx: { 0: [1], 1: [2] }, tx: { 0: [10] } } }) },
    { name: 'Host B', stats: createHostStats(1000, { pifs: { rx: { 0: [4] }, tx: { 0: [20] } } }) },
  ]

  expect(getChart(mountCharts(hostsStats), 'network')?.data.map(series => series.label)).toEqual([
    t('series-upload', { name: 'Host A' }),
    t('series-upload', { name: 'Host B' }),
    t('series-download', { name: 'Host A' }),
    t('series-download', { name: 'Host B' }),
  ])

  expect(
    getChart(mountCharts(hostsStats, true), 'network')?.data.map(({ label, data }) => ({ label, value: data[0].value }))
  ).toEqual([
    { label: t('series-upload', { name: t('all') }), value: 30 },
    { label: t('series-download', { name: t('all') }), value: 7 },
  ])
})
