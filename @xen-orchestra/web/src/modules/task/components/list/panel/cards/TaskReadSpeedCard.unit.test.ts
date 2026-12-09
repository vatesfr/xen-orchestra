import TaskReadSpeedCard from '@/modules/task/components/list/panel/cards/TaskReadSpeedCard.vue'
import type { FrontXoTask } from '@/modules/task/remote-resources/use-xo-task-collection.ts'
import type { ReadSample } from '@/modules/task/utils/task-read-history.util.ts'
import { createTask } from '@/test/create-task.ts'
import { findPanelCardTitle, findPanelCardTitleLabel } from '@/test/find-card-title.ts'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { t } from '@/test/i18n.ts'
import { findLinearChart, formatChartValue, VtsLinearChartStub } from '@/test/linear-chart-stub.ts'
import { NOW } from '@/test/now.ts'
import { formatTimeout } from '@core/utils/time.util.ts'
import { mount } from '@vue/test-utils'

const MIB = 1024 ** 2
const DURATION = 120_000

// 2 minutes at a steady 100 MiB/s, sampled every 10 seconds
const samples: ReadSample[] = Array.from({ length: 13 }, (_, i) => [NOW - DURATION + i * 10_000, i * 1000 * MIB])

function mountCard(task: FrontXoTask = createTask({ start: NOW - DURATION })) {
  return mount(TaskReadSpeedCard, {
    props: { task, samples },
    global: createGlobalTestConfig({ stubs: { VtsLinearChart: VtsLinearChartStub } }),
  })
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(NOW)
})

afterEach(() => {
  vi.useRealTimers()
})

it('renders the card title', () => {
  expect(findPanelCardTitleLabel(mountCard())).toBe(t('transfer-speed'))
})

it('describes the period since the start of a running task', () => {
  const duration = formatTimeout(DURATION, 'en')

  expect(findPanelCardTitle(mountCard())).toContain(t('since-start', { duration }))
})

it('describes the whole period of an ended task', () => {
  const task = createTask({ start: NOW - DURATION, end: NOW, status: 'success' })
  const duration = formatTimeout(DURATION, 'en')

  expect(findPanelCardTitle(mountCard(task))).toContain(t('whole-task', { duration }))
})

it('draws the compact chart live while the task runs, frozen once it has ended', () => {
  expect(findLinearChart(mountCard()).props()).toMatchObject({ compact: true, live: true })

  const ended = createTask({ start: NOW - DURATION, end: NOW, status: 'success' })
  expect(findLinearChart(mountCard(ended)).props()).toMatchObject({ compact: true, live: false })
})

it('plots the reading speed with a rounded maximum and one decimal', () => {
  const wrapper = mountCard()
  const chart = findLinearChart(wrapper)

  const [series] = chart.props('data')
  expect(series.label).toBe(t('read'))
  expect(series.data.length).toBeGreaterThan(0)
  for (const { value } of series.data) {
    expect(value).toBeCloseTo(100 * MIB, -3)
  }

  expect(chart.props('maxValue')).toBe(100 * MIB)
  expect(formatChartValue(wrapper, 182.44 * MIB)).toBe('182.4 MiB/s')
})
