import VtsActionButton from '@core/components/action-button/VtsActionButton.vue'
import { createGlobalTestConfig } from '@core-test/create-global-test-config.ts'
import { mount } from '@vue/test-utils'

function mountButton(reservedLabels?: string[]) {
  return mount(VtsActionButton, {
    props: { variant: 'tertiary', accent: 'brand', reservedLabels },
    slots: { default: 'Connect' },
    global: createGlobalTestConfig(),
  })
}

function findReservedLabels(wrapper: ReturnType<typeof mountButton>) {
  return wrapper.findAll('[data-label]').map(label => label.attributes('data-label'))
}

it('reserves the room of every label it can show, without adding them to its text', () => {
  const wrapper = mountButton(['Connect', 'Disable'])

  expect(findReservedLabels(wrapper)).toEqual(['Connect', 'Disable'])
  expect(wrapper.text()).toBe('Connect')
})

it('reserves no room without labels to reserve', () => {
  expect(findReservedLabels(mountButton())).toEqual([])
})
