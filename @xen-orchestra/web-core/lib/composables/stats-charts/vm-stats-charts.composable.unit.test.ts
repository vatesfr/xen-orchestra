import type { StatsChartViews } from '@core/composables/stats-charts/stats-chart-builders.composable.ts'
import { useVmStatsCharts } from '@core/composables/stats-charts/vm-stats-charts.composable.ts'
import { t } from '@core-test/i18n.ts'
import { mountComposable } from '@core-test/mount-composable.ts'
import type { XapiVmStats } from '@vates/types/common'

function createVmStats(stats: XapiVmStats['stats']): XapiVmStats {
  return { endTimestamp: 1000, interval: 5, stats }
}

function mountCharts(stats: XapiVmStats, views: StatsChartViews = {}) {
  const { wrapper } = mountComposable(() => ({ charts: useVmStatsCharts(stats, views) }))

  return wrapper.vm.charts
}

it('shows the CPU, RAM, network and disk charts', () => {
  expect(mountCharts(createVmStats({})).map(chart => chart.id)).toEqual(['cpu', 'ram', 'network', 'disk'])
})

it('averages the vCPUs by default, or draws one line per vCPU', () => {
  const stats = createVmStats({ cpus: { 0: [10], 1: [30], 2: [20] } })

  expect(
    mountCharts(stats)
      .find(chart => chart.id === 'cpu')
      ?.data.map(({ label, data }) => [label, data[0].value])
  ).toEqual([[t('average-of-n-vcpus', 3), 20]])
  expect(
    mountCharts(stats, { cpu: 'detailed' })
      .find(chart => chart.id === 'cpu')
      ?.data.map(series => series.label)
  ).toEqual([t('vcpu-n', { n: 0 }), t('vcpu-n', { n: 1 }), t('vcpu-n', { n: 2 })])
})

it('sums the throughput of every interface and every disk by default', () => {
  const charts = mountCharts(
    createVmStats({
      vifs: { rx: { 0: [1], 1: [2] }, tx: {} },
      xvds: { r: { a: [1], b: [3] }, w: { b: [2] } },
    })
  )

  expect(charts.find(chart => chart.id === 'network')?.data.map(({ label, data }) => [label, data[0].value])).toEqual([
    [t('series-total', { direction: t('network-download'), scope: t('all-interfaces') }), 3],
  ])
  expect(charts.find(chart => chart.id === 'disk')?.data.map(({ label, data }) => [label, data[0].value])).toEqual([
    [t('series-total', { direction: t('read'), scope: t('all-disks') }), 4],
    [t('series-total', { direction: t('write'), scope: t('all-disks') }), 2],
  ])
})

it('names the VIFs after their device and the disks after their XVD letter in the detailed views', () => {
  const charts = mountCharts(
    createVmStats({
      vifs: { rx: { 0: [1] }, tx: {} },
      xvds: { r: { a: [1] }, w: { b: [2] } },
    }),
    { network: 'detailed', disk: 'detailed' }
  )

  expect(charts.find(chart => chart.id === 'network')?.data.map(series => series.label)).toEqual([
    t('series-detail', { name: t('vif-device', { device: 0 }), direction: t('network-download') }),
  ])
  expect(charts.find(chart => chart.id === 'disk')?.data.map(series => series.label)).toEqual([
    t('series-detail', { name: 'xvda', direction: t('read') }),
    t('series-detail', { name: 'xvdb', direction: t('write') }),
  ])
})

it('has no view to switch for the RAM, a single line', () => {
  expect(mountCharts(createVmStats({})).find(chart => chart.id === 'ram')?.viewLabels).toBeUndefined()
})

it('explains that the RAM usage needs the guest tools when the VM does not report its free memory', () => {
  const ramChart = mountCharts(createVmStats({ memory: [100] })).find(chart => chart.id === 'ram')

  expect(ramChart?.data).toEqual([])
  expect(ramChart?.noDataMessage).toBe(t('ram-usage-requires-guest-tools'))
})

it('draws the used RAM when the guest tools report the free memory', () => {
  const ramChart = mountCharts(createVmStats({ memory: [100], memoryFree: [25] })).find(chart => chart.id === 'ram')

  expect(ramChart?.data[0].data[0].value).toBe(75)
  expect(ramChart?.noDataMessage).toBeUndefined()
})
