import { useVmStatsCharts } from '@core/composables/stats-charts/vm-stats-charts.composable.ts'
import { t } from '@core-test/i18n.ts'
import { mountComposable } from '@core-test/mount-composable.ts'
import type { XapiVmStats } from '@vates/types/common'

function createVmStats(stats: XapiVmStats['stats']): XapiVmStats {
  return { endTimestamp: 1000, interval: 5, stats }
}

function mountCharts(stats: XapiVmStats) {
  const { wrapper } = mountComposable(() => ({ charts: useVmStatsCharts(stats, false) }))

  return wrapper.vm.charts
}

it('shows the CPU, RAM, network and disk charts', () => {
  expect(mountCharts(createVmStats({})).map(chart => chart.id)).toEqual(['cpu', 'ram', 'network', 'disk'])
})

it('names the VIFs after their device and the disks after their XVD letter', () => {
  const charts = mountCharts(
    createVmStats({
      vifs: { rx: { 0: [1] }, tx: {} },
      xvds: { r: { a: [1] }, w: { b: [2] } },
    })
  )

  expect(charts.find(chart => chart.id === 'network')?.data.map(series => series.label)).toEqual([
    t('series-download', { name: t('vif-device', { device: 0 }) }),
  ])
  expect(charts.find(chart => chart.id === 'disk')?.data.map(series => series.label)).toEqual([
    t('series-read', { name: 'xvda' }),
    t('series-write', { name: 'xvdb' }),
  ])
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
