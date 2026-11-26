import { type PoolHostStats, usePoolStatsCharts } from '@core/composables/stats-charts/pool-stats-charts.composable.ts'
import type { StatsChartViews } from '@core/types/stats-chart.ts'
import { t } from '@core-test/i18n.ts'
import { mountComposable } from '@core-test/mount-composable.ts'
import type { XapiHostStats } from '@vates/types/common'

function createHostStats(endTimestamp: number, stats: XapiHostStats['stats']): XapiHostStats {
  return { endTimestamp, interval: 5, stats }
}

function mountCharts(namedHostsStats: (PoolHostStats & { name: string })[], views: StatsChartViews = {}) {
  const hostsStats = namedHostsStats.map(({ id, stats }) => ({ id, stats }))

  const getHostName = (id: string) => namedHostsStats.find(host => host.id === id)!.name

  const { wrapper } = mountComposable(() => ({ charts: usePoolStatsCharts(hostsStats, getHostName, views) }))

  return wrapper.vm.charts
}

function getChart(charts: ReturnType<typeof mountCharts>, id: string) {
  return charts.find(chart => chart.id === id)
}

const cpuHostsStats = [
  { id: 'Small host', name: 'Small host', stats: createHostStats(1000, { cpus: { 0: [100] } }) },
  { id: 'Big host', name: 'Big host', stats: createHostStats(1000, { cpus: { 0: [10], 1: [30], 2: [0] } }) },
]

it('has no chart without any running host', () => {
  expect(mountCharts([])).toEqual([])
})

it('draws one line per host, sorted by name, in the detailed view', () => {
  const charts = mountCharts(
    [
      { id: 'Host B', name: 'Host B', stats: createHostStats(1000, { load: [1] }) },
      { id: 'Host A', name: 'Host A', stats: createHostStats(1000, { load: [2] }) },
    ],
    { load: 'detailed' }
  )

  expect(getChart(charts, 'load')?.data.map(series => series.label)).toEqual(['Host A', 'Host B'])
})

it('averages every CPU of the pool by default, so that a host with more CPUs counts more', () => {
  const cpuChart = getChart(mountCharts(cpuHostsStats), 'cpu')

  expect(cpuChart?.data.map(({ label, data }) => [label, data[0].value])).toEqual([[t('average-of-n-cpus', 4), 35]])
  expect(cpuChart?.maxValue).toBe(100)
})

it('averages the CPUs of each host in the detailed view, still on a 100% scale', () => {
  const cpuChart = getChart(mountCharts(cpuHostsStats, { cpu: 'detailed' }), 'cpu')

  expect(cpuChart?.data.find(series => series.label === 'Big host')?.data[0].value).toBeCloseTo(40 / 3)
  expect(cpuChart?.data.find(series => series.label === 'Small host')?.data[0].value).toBe(100)
  expect(cpuChart?.maxValue).toBe(100)
})

it('drops the samples a host has past the others, so that the aggregated lines cover every host', () => {
  const charts = mountCharts([
    { id: 'Late host', name: 'Late host', stats: createHostStats(1000, { load: [1, 1] }) },
    { id: 'Early host', name: 'Early host', stats: createHostStats(1005, { load: [2, 2, 2] }) },
  ])

  expect(getChart(charts, 'load')?.data).toEqual([
    {
      label: t('average-of-n-hosts', 2),
      data: [
        { timestamp: 995_000, value: 1.5 },
        { timestamp: 1_000_000, value: 1.5 },
      ],
    },
  ])
})

it('starts the aggregated lines at the oldest sample every host has, while a host has moved to the next step', () => {
  const charts = mountCharts([
    {
      id: 'Late host',
      name: 'Late host',
      stats: createHostStats(1000, { load: [8, 1, 1], memory: [10, 10, 10], memoryFree: [2, 5, 5] }),
    },
    {
      id: 'Early host',
      name: 'Early host',
      stats: createHostStats(1005, { load: [2, 2, 2], memory: [10, 10, 10], memoryFree: [5, 5, 5] }),
    },
  ])

  expect(getChart(charts, 'load')?.data[0].data).toEqual([
    { timestamp: 995_000, value: 1.5 },
    { timestamp: 1_000_000, value: 1.5 },
  ])
  expect(getChart(charts, 'ram')?.data[0].data.map(point => point.value)).toEqual([10, 10])
})

it('keeps the newest samples when a host lags behind, and shifts that host onto its own timestamps', () => {
  const charts = mountCharts(
    [
      { id: 'Up-to-date host', name: 'Up-to-date host', stats: createHostStats(1000, { load: [1, 1, 1] }) },
      { id: 'Lagging host', name: 'Lagging host', stats: createHostStats(600, { load: [2, 2, 2] }) },
    ],
    { load: 'detailed' }
  )

  const [laggingHostLoad, upToDateHostLoad] = getChart(charts, 'load')?.data ?? []

  expect(upToDateHostLoad.data.map(point => point.value)).toEqual([1, 1, 1])
  expect(upToDateHostLoad.data.at(-1)?.timestamp).toBe(1_000_000)
  expect(laggingHostLoad.data.map(point => point.value)).toEqual([null, null, null])
})

it('sums the used RAM of the pool on its total memory by default, or scales each host to the biggest one', () => {
  const hostsStats = [
    { id: 'Host A', name: 'Host A', stats: createHostStats(1000, { memory: [100], memoryFree: [50] }) },
    { id: 'Host B', name: 'Host B', stats: createHostStats(1000, { memory: [300], memoryFree: [100] }) },
  ]

  const aggregatedChart = getChart(mountCharts(hostsStats), 'ram')

  expect(aggregatedChart?.data.map(({ label, data }) => [label, data[0].value])).toEqual([[t('used'), 250]])
  expect(aggregatedChart?.maxValue).toBe(400)

  const detailedChart = getChart(mountCharts(hostsStats, { ram: 'detailed' }), 'ram')

  expect(detailedChart?.data.map(series => series.label)).toEqual(['Host A', 'Host B'])
  expect(detailedChart?.maxValue).toBe(300)
})

it('sums the network of the pool by default, or draws the directions of each host', () => {
  const hostsStats = [
    {
      id: 'Host A',
      name: 'Host A',
      stats: createHostStats(1000, { pifs: { rx: { 0: [1], 1: [2] }, tx: { 0: [10] } } }),
    },
    { id: 'Host B', name: 'Host B', stats: createHostStats(1000, { pifs: { rx: { 0: [4] }, tx: { 0: [20] } } }) },
  ]

  expect(getChart(mountCharts(hostsStats), 'network')?.data.map(({ label, data }) => [label, data[0].value])).toEqual([
    [t('series-total-all-hosts', { direction: t('network-download') }), 7],
    [t('series-total-all-hosts', { direction: t('network-upload') }), 30],
  ])

  expect(
    getChart(mountCharts(hostsStats, { network: 'detailed' }), 'network')?.data.map(series => series.label)
  ).toEqual([
    t('series-detail', { name: 'Host A', direction: t('network-download') }),
    t('series-detail', { name: 'Host A', direction: t('network-upload') }),
    t('series-detail', { name: 'Host B', direction: t('network-download') }),
    t('series-detail', { name: 'Host B', direction: t('network-upload') }),
  ])
})

it('keeps apart the network of hosts with the same name', () => {
  const hostsStats = [
    { id: 'b', name: 'Host', stats: createHostStats(1000, { pifs: { rx: { 0: [2] }, tx: { 0: [20] } } }) },
    { id: 'a', name: 'Host', stats: createHostStats(1000, { pifs: { rx: { 0: [1] }, tx: { 0: [10] } } }) },
  ]

  expect(
    getChart(mountCharts(hostsStats, { network: 'detailed' }), 'network')?.data.map(({ data }) => data[0].value)
  ).toEqual([1, 10, 2, 20])
})

it('gives each host one color and each direction its own line type in the detailed network view', () => {
  const hostsStats = [
    { id: 'Host A', name: 'Host A', stats: createHostStats(1000, { pifs: { rx: { 0: [1] }, tx: { 0: [10] } } }) },
    { id: 'Host B', name: 'Host B', stats: createHostStats(1000, { pifs: { rx: { 0: [2] }, tx: { 0: [20] } } }) },
  ]

  expect(
    getChart(mountCharts(hostsStats, { network: 'detailed' }), 'network')?.data.map(({ colorIndex, lineType }) => [
      colorIndex,
      lineType,
    ])
  ).toEqual([
    [0, 'solid'],
    [0, 'dashed'],
    [1, 'solid'],
    [1, 'dashed'],
  ])
})
