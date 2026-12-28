import { useChartPercentFormatter } from '@core/composables/chart-percent-formatter.composable.ts'
import type { LinearChartData, SampleValues, SamplesWindow, ValueFormatter } from '@core/types/chart.ts'
import type { NamedSamples, StatsChart, StatsChartView, ThroughputDirection } from '@core/types/stats-chart.ts'
import {
  addHeadroom,
  getLinearChartLineType,
  getMaxSample,
  subtractSamples,
  toLinearChartSeries,
} from '@core/utils/linear-chart-series.util.ts'
import { formatChartBytes } from '@core/utils/size.util.ts'
import { averageLine, sumLine, toNamedSamples } from '@core/utils/stats-chart.util.ts'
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

  const formatPercent = useChartPercentFormatter()

  const formatLoad: ValueFormatter = value =>
    value === null ? '' : n(value, { minimumSignificantDigits: 3, maximumSignificantDigits: 3 })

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
      valueFormatter: formatChartBytes,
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
      valueFormatter: formatChartBytes,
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

  function buildCoresChart(
    window: SamplesWindow,
    cpus: Record<string, SampleValues> | undefined,
    view: StatsChartView,
    coreType: 'cpu' | 'vcpu'
  ): StatsChart {
    const isVcpu = coreType === 'vcpu'

    const samples = toNamedSamples(cpus, key => (isVcpu ? t('vcpu-n', { n: key }) : t('cpu-n', { n: key })))

    const averageName = isVcpu ? t('average-of-n-vcpus', samples.length) : t('average-of-n-cpus', samples.length)

    return buildCpuChart(window, view === 'aggregated' ? averageLine(averageName, samples) : samples, {
      viewLabels: { aggregated: t('average'), detailed: isVcpu ? t('per-vcpu') : t('per-cpu') },
    })
  }

  function buildInterfacesChart(
    window: SamplesWindow,
    interfaces: { rx?: Record<string, SampleValues>; tx?: Record<string, SampleValues> } | undefined,
    view: StatsChartView,
    getInterfaceName: (key: string) => string
  ): StatsChart {
    return buildThroughputChart(
      'network',
      window,
      getThroughputSamples(
        view,
        [
          { label: t('network-download'), samples: toNamedSamples(interfaces?.rx, getInterfaceName) },
          { label: t('network-upload'), samples: toNamedSamples(interfaces?.tx, getInterfaceName) },
        ],
        direction => t('series-total-all-interfaces', { direction })
      ),
      { viewLabels: { aggregated: t('total'), detailed: t('per-interface') } }
    )
  }

  function getUsedRamSamples(memory: SampleValues | undefined, memoryFree: SampleValues | undefined): NamedSamples[] {
    return memory && memoryFree ? [{ name: t('used'), values: subtractSamples(memory, memoryFree) }] : []
  }

  return {
    buildCpuChart,
    buildRamChart,
    buildThroughputChart,
    buildLoadChart,
    buildCoresChart,
    buildInterfacesChart,
    getThroughputSamples,
    getUsedRamSamples,
  }
}
