import type { LinearChartData, ValueFormatter } from '@core/types/chart.ts'
import {
  getMaxSample,
  roundUpToMagnitude,
  type SampleValues,
  type SamplesWindow,
  subtractSamples,
  sumSamples,
  toLinearChartSeries,
} from '@core/utils/linear-chart-series.util.ts'
import { formatSize } from '@core/utils/size.util.ts'
import { useI18n } from 'vue-i18n'

export type StatsChart = {
  id: 'cpu' | 'ram' | 'network' | 'disk' | 'load'
  title: string
  data: LinearChartData
  maxValue: number
  valueFormatter: ValueFormatter
  noDataMessage?: string
}

// One line of a chart: a CPU, a network interface, a host…
export type NamedSamples = { name: string; values: SampleValues }

type ThroughputDirection = 'download' | 'upload' | 'read' | 'write'

type ChartOptions = { withTotal?: boolean; maxValue?: number }

const ONE_GIB = 1024 ** 3

const ONE_KIB = 1024

export function toNamedSamples(
  records: Record<string, SampleValues> | undefined,
  getName: (key: string) => string
): NamedSamples[] {
  return Object.entries(records ?? {}).map(([key, values]) => ({ name: getName(key), values }))
}

function getDataMax(data: LinearChartData): number {
  return getMaxSample(data.flatMap(series => series.data.map(point => point.value)))
}

export function useStatsChartBuilders() {
  const { t, n } = useI18n()

  const formatPercent: ValueFormatter = value => (value === null ? '' : n(value / 100, 'percent'))

  // As in XO 5, 3 significant digits (0.500, 1.25, 12.0)
  const formatLoad: ValueFormatter = value =>
    value === null ? '' : n(value, { minimumSignificantDigits: 3, maximumSignificantDigits: 3 })

  const formatBytes: ValueFormatter = value => (value === null ? '' : formatSize(value, 1))

  const directionLabels: Record<ThroughputDirection, (name: string) => string> = {
    download: name => t('series-download', { name }),
    upload: name => t('series-upload', { name }),
    read: name => t('series-read', { name }),
    write: name => t('series-write', { name }),
  }

  // As in XO 5, the total is dashed to set it apart from the lines it sums
  function toChartData(
    window: SamplesWindow,
    samples: NamedSamples[],
    withTotal = false,
    totalLabel = t('all')
  ): LinearChartData {
    const data = samples.map(({ name, values }) => toLinearChartSeries(window, name, values))

    if (withTotal && samples.length > 0) {
      data.push({
        ...toLinearChartSeries(window, totalLabel, sumSamples(samples.map(({ values }) => values))),
        dashed: true,
      })
    }

    return data
  }

  // As in XO 5, the CPU total is a sum, so the scale goes up to 100% per CPU when it's shown
  function buildCpuChart(
    window: SamplesWindow,
    samples: NamedSamples[],
    { withTotal, maxValue = withTotal ? samples.length * 100 : 100 }: ChartOptions
  ): StatsChart {
    return {
      id: 'cpu',
      title: t('cpu-usage'),
      data: toChartData(window, samples, withTotal),
      maxValue: maxValue || 100,
      valueFormatter: formatPercent,
    }
  }

  function buildRamChart(
    window: SamplesWindow,
    samples: NamedSamples[],
    { withTotal, maxValue, noDataMessage }: ChartOptions & { noDataMessage?: string }
  ): StatsChart {
    return {
      id: 'ram',
      title: t('ram-usage'),
      data: toChartData(window, samples, withTotal),
      maxValue: maxValue || ONE_GIB,
      valueFormatter: formatBytes,
      noDataMessage,
    }
  }

  function buildThroughputChart(
    id: 'network' | 'disk',
    window: SamplesWindow,
    groups: { direction: ThroughputDirection; samples: NamedSamples[] }[],
    { withTotal }: ChartOptions
  ): StatsChart {
    const data = groups.flatMap(({ direction, samples }) => {
      const getLabel = directionLabels[direction]

      return toChartData(
        window,
        samples.map(({ name, values }) => ({ name: getLabel(name), values })),
        withTotal,
        getLabel(t('all'))
      )
    })

    return {
      id,
      title: id === 'network' ? t('network-throughput') : t('vdi-throughput'),
      data,
      maxValue: roundUpToMagnitude(getDataMax(data)) || ONE_KIB,
      valueFormatter: formatBytes,
    }
  }

  function buildLoadChart(
    window: SamplesWindow,
    samples: NamedSamples[],
    { withTotal }: ChartOptions = {}
  ): StatsChart {
    const data = toChartData(window, samples, withTotal)

    return {
      id: 'load',
      title: t('load-average'),
      data,
      maxValue: roundUpToMagnitude(getDataMax(data)) || 1,
      valueFormatter: formatLoad,
    }
  }

  function getCpuSamples(cpus: Record<string, SampleValues> | undefined): NamedSamples[] {
    return toNamedSamples(cpus, key => t('cpu-n', { n: key }))
  }

  function getUsedRamSamples(memory: SampleValues | undefined, memoryFree: SampleValues | undefined): NamedSamples[] {
    return memory && memoryFree ? [{ name: t('used'), values: subtractSamples(memory, memoryFree) }] : []
  }

  return { buildCpuChart, buildRamChart, buildThroughputChart, buildLoadChart, getCpuSamples, getUsedRamSamples }
}
