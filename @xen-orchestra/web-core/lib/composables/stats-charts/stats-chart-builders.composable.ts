import type { LinearChartData, ValueFormatter } from '@core/types/chart.ts'
import type { NamedSamples, StatsChart, StatsChartView, ThroughputDirection } from '@core/types/stats-chart.ts'
import {
  addHeadroom,
  getLinearChartLineType,
  getMaxSample,
  type SampleValues,
  type SamplesWindow,
  subtractSamples,
  toLinearChartSeries,
} from '@core/utils/linear-chart-series.util.ts'
import { formatSize } from '@core/utils/size.util.ts'
import { sumLine } from '@core/utils/stats-chart.util.ts'
import { useI18n } from 'vue-i18n'

type ChartOptions = { viewLabels?: Record<StatsChartView, string> }

const ONE_GIB = 1024 ** 3

const ONE_KIB = 1024

function getDataMax(data: LinearChartData): number {
  return getMaxSample(data.flatMap(series => series.data.map(point => point.value)))
}

function toChartData(window: SamplesWindow, samples: NamedSamples[]): LinearChartData {
  return samples.map(({ name, values, colorIndex, lineType }) => ({
    ...toLinearChartSeries(window, name, values),
    colorIndex,
    lineType,
  }))
}

export function useStatsChartBuilders() {
  const { t, n } = useI18n()

  const formatPercent: ValueFormatter = value => (value === null ? '' : n(value / 100, 'percent'))

  const formatLoad: ValueFormatter = value =>
    value === null ? '' : n(value, { minimumSignificantDigits: 3, maximumSignificantDigits: 3 })

  const formatBytes: ValueFormatter = value => (value === null ? '' : formatSize(value, 1))

  function buildCpuChart(window: SamplesWindow, samples: NamedSamples[], { viewLabels }: ChartOptions): StatsChart {
    return {
      id: 'cpu',
      title: t('cpu-usage'),
      data: toChartData(window, samples),
      maxValue: 100,
      valueFormatter: formatPercent,
      viewLabels,
    }
  }

  function buildRamChart(
    window: SamplesWindow,
    samples: NamedSamples[],
    { maxValue, noDataMessage, viewLabels }: ChartOptions & { maxValue: number; noDataMessage?: string }
  ): StatsChart {
    return {
      id: 'ram',
      title: t('ram-usage'),
      data: toChartData(window, samples),
      maxValue: maxValue || ONE_GIB,
      valueFormatter: formatBytes,
      noDataMessage,
      viewLabels,
    }
  }

  function getThroughputSamples(
    view: StatsChartView,
    directions: ThroughputDirection[],
    getTotalLabel: (direction: string) => string
  ): NamedSamples[] {
    if (view === 'aggregated') {
      return directions.flatMap(({ label, samples }) => sumLine(getTotalLabel(label), samples))
    }

    const getKey = ({ key, name }: NamedSamples) => key ?? name

    const keys = [...new Set(directions.flatMap(({ samples }) => samples.map(getKey)))]

    // One color per object (host, interface, disk) and one line type per direction
    return keys.flatMap((key, keyIndex) =>
      directions.flatMap(({ label, samples }, directionIndex) =>
        samples
          .filter(sample => getKey(sample) === key)
          .map(({ name, values }) => ({
            name: t('series-detail', { name, direction: label }),
            key,
            values,
            colorIndex: keyIndex,
            lineType: getLinearChartLineType(directionIndex),
          }))
      )
    )
  }

  function buildThroughputChart(
    id: 'network' | 'disk',
    window: SamplesWindow,
    samples: NamedSamples[],
    { viewLabels }: ChartOptions
  ): StatsChart {
    const data = toChartData(window, samples)

    return {
      id,
      title: id === 'network' ? t('network-throughput') : t('vdi-throughput'),
      data,
      maxValue: addHeadroom(getDataMax(data)) || ONE_KIB,
      valueFormatter: formatBytes,
      viewLabels,
    }
  }

  function buildLoadChart(
    window: SamplesWindow,
    samples: NamedSamples[],
    { viewLabels }: ChartOptions = {}
  ): StatsChart {
    const data = toChartData(window, samples)

    return {
      id: 'load',
      title: t('load-average'),
      data,
      maxValue: addHeadroom(getDataMax(data)) || 1,
      valueFormatter: formatLoad,
      viewLabels,
    }
  }

  function getUsedRamSamples(memory: SampleValues | undefined, memoryFree: SampleValues | undefined): NamedSamples[] {
    return memory && memoryFree ? [{ name: t('used'), values: subtractSamples(memory, memoryFree) }] : []
  }

  return {
    buildCpuChart,
    buildRamChart,
    buildThroughputChart,
    buildLoadChart,
    getThroughputSamples,
    getUsedRamSamples,
  }
}
