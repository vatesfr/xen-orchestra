import UiCheckbox from '@core/components/ui/checkbox/UiCheckbox.vue'
import UiTableProperties, { type TableProperty } from '@core/components/ui/table-properties/UiTableProperties.vue'
import { createGlobalTestConfig } from '@core-test/create-global-test-config.ts'
import { getButton, getUiButton } from '@core-test/get-button.ts'
import { getComponentByLabel } from '@core-test/get-component-by-label.ts'
import { t } from '@core-test/i18n.ts'
import { getPropertyCheckbox } from '@core-test/table-properties.ts'
import { mount, type VueWrapper } from '@vue/test-utils'

const properties: TableProperty[] = [
  { id: 'name', label: 'Name', visible: true, disabled: true },
  { id: 'description', label: 'Description', visible: false },
  { id: 'vcpus', label: 'vCPUs', visible: true },
]

function mountTableProperties(props: { properties?: TableProperty[]; mobile?: boolean } = {}) {
  return mount(UiTableProperties, {
    global: createGlobalTestConfig(),
    props: { properties, mobile: false, ...props },
    attachTo: document.body,
  })
}

function readProperties(wrapper: VueWrapper) {
  return wrapper.findAll('.item').map(item => {
    const checkbox = item.getComponent(UiCheckbox)

    return {
      label: item.get('.label').text(),
      checked: checkbox.props('modelValue'),
      disabled: checkbox.props('disabled') === true,
    }
  })
}

it('lists each property with a checkbox checked when it is visible', () => {
  expect(readProperties(mountTableProperties())).toEqual([
    { label: 'Name', checked: true, disabled: true },
    { label: 'Description', checked: false, disabled: false },
    { label: 'vCPUs', checked: true, disabled: false },
  ])
})

it('gives the reason of a disabled property under its label', () => {
  const [name, ...others] = properties
  const wrapper = mountTableProperties({ properties: [{ ...name, disabledReason: 'Always shown' }, ...others] })

  expect(wrapper.findAll('.item').map(item => item.text())).toEqual(['NameAlways shown', 'Description', 'vCPUs'])
})

it('toggles a property from its label', async () => {
  const wrapper = mountTableProperties()

  await getComponentByLabel(wrapper.findAll('label'), 'Description').trigger('click')

  expect(wrapper.emitted('toggle')).toEqual([['description', true]])
})

it.each([
  { label: 'Description', id: 'description', visible: true },
  { label: 'vCPUs', id: 'vcpus', visible: false },
])('emits the new visibility of the property whose checkbox changes', async ({ label, id, visible }) => {
  const wrapper = mountTableProperties()

  await getPropertyCheckbox(wrapper, label).setValue(visible)

  expect(wrapper.emitted('toggle')).toEqual([[id, visible]])
})

it.each([
  {
    case: 'every enabled property is visible',
    visible: [true, true],
    expected: { seeAll: true, hideAll: false },
  },
  {
    case: 'every enabled property is hidden',
    visible: [false, false],
    expected: { seeAll: false, hideAll: true },
  },
  {
    case: 'some enabled properties are visible',
    visible: [false, true],
    expected: { seeAll: false, hideAll: false },
  },
])('disables the buttons that would change nothing when $case', ({ visible, expected }) => {
  const wrapper = mountTableProperties({
    properties: [properties[0], { ...properties[1], visible: visible[0] }, { ...properties[2], visible: visible[1] }],
  })

  expect({
    seeAll: getUiButton(wrapper, t('action:see-all')).props('disabled'),
    hideAll: getUiButton(wrapper, t('action:hide-all')).props('disabled'),
  }).toEqual(expected)
})

it.each([
  { button: 'action:see-all', event: 'showAll' },
  { button: 'action:hide-all', event: 'hideAll' },
])('emits $event from its button', async ({ button, event }) => {
  const wrapper = mountTableProperties()

  await getButton(wrapper, t(button)).trigger('click')

  expect(wrapper.emitted(event)).toHaveLength(1)
})

it('emits close from its close button', async () => {
  const wrapper = mountTableProperties()

  await getButton(wrapper, t('action:close')).trigger('click')

  expect(wrapper.emitted('close')).toHaveLength(1)
  expect(wrapper.classes()).not.toContain('mobile')
})

describe('mobile', () => {
  it.each(['action:close', 'done'])('emits close from the "%s" button', async label => {
    const wrapper = mountTableProperties({ mobile: true })

    await getButton(wrapper, t(label)).trigger('click')

    expect(wrapper.emitted('close')).toHaveLength(1)
    expect(wrapper.classes()).toContain('mobile')
  })
})
