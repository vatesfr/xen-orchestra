import BackupJobFormCheckbox from '@/modules/backup-job/components/form/inputs/BackupJobFormCheckbox.vue'
import { getCheckbox } from '@/test/get-checkbox.ts'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { dangerMessage } from '@core-test/field-messages.ts'
import { findInfoLabels } from '@core-test/find-accented-labels.ts'
import { mount } from '@vue/test-utils'

type CheckboxProps = InstanceType<typeof BackupJobFormCheckbox>['$props']

function mountCheckbox(props: Partial<CheckboxProps> = {}) {
  return mount(BackupJobFormCheckbox, {
    props: { label: 'Offline backup', modelValue: false, ...props },
    global: createGlobalTestConfig(),
  })
}

it('shows its label', () => {
  expect(() => getCheckbox(mountCheckbox(), 'Offline backup')).not.toThrow()
})

it('shows no message without info nor error', () => {
  expect(findInfoLabels(mountCheckbox())).toEqual([])
})

it('shows the info, then the error', () => {
  const wrapper = mountCheckbox({
    info: 'The VMs will be shut down',
    error: dangerMessage('Select at least one option'),
  })

  expect(findInfoLabels(wrapper)).toEqual(['The VMs will be shut down', 'Select at least one option'])
})

it('is checked according to its model', () => {
  const isChecked = (modelValue: boolean) =>
    getCheckbox(mountCheckbox({ modelValue }), 'Offline backup').element.checked

  expect({ whenFalse: isChecked(false), whenTrue: isChecked(true) }).toEqual({ whenFalse: false, whenTrue: true })
})

it('updates its model when it is checked', async () => {
  const wrapper = mountCheckbox()

  await getCheckbox(wrapper, 'Offline backup').setValue(true)

  expect(wrapper.emitted('update:modelValue')).toEqual([[true]])
})
