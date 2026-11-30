import BackupJobFormCalendarValuesCard from '@/modules/backup-job/components/form/inputs/BackupJobFormCalendarValuesCard.vue'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import type { InputWrapperMessage } from '@core/components/input-wrapper/VtsInputWrapper.vue'
import { itEmitsOnClick } from '@core-test/emits-on-click.ts'
import { dangerMessage } from '@core-test/field-messages.ts'
import { findInfoLabels } from '@core-test/find-accented-labels.ts'
import { findButtonLabels } from '@core-test/get-button.ts'
import { mount } from '@vue/test-utils'

const WEEK_DAY_OPTIONS = [
  { label: 'Mon', value: 1 },
  { label: 'Tue', value: 2 },
  { label: 'Wed', value: 3 },
]

function mountValuesCard(modelValue: number[], error?: InputWrapperMessage) {
  return mount(BackupJobFormCalendarValuesCard, {
    props: { label: 'Days of the week', options: WEEK_DAY_OPTIONS, columns: 7, modelValue, error },
    global: createGlobalTestConfig(),
  })
}

it('shows its title', () => {
  expect(mountValuesCard([]).text()).toContain('Days of the week')
})

it('highlights the selected values', () => {
  const wrapper = mountValuesCard([1, 3])

  expect(findButtonLabels(wrapper, '.schedule-cron-value-button.selected')).toEqual(['Mon', 'Wed'])
})

itEmitsOnClick(
  'adds a value to the selection, keeping it sorted',
  () => mountValuesCard([3]),
  'Mon',
  'update:modelValue',
  [[1, 3]]
)

itEmitsOnClick('removes a value from the selection', () => mountValuesCard([1, 3]), 'Wed', 'update:modelValue', [[1]])

it('shows no error by default', () => {
  const wrapper = mountValuesCard([])

  expect(findInfoLabels(wrapper)).toEqual([])
  expect(wrapper.find('.schedule-values-card.error').exists()).toBe(false)
})

it('shows the error, and highlights the card', () => {
  const wrapper = mountValuesCard([], dangerMessage('Select at least one day.'))

  expect(findInfoLabels(wrapper)).toEqual(['Select at least one day.'])
  expect(wrapper.find('.schedule-values-card.error').exists()).toBe(true)
})
