import VtsCollapsedListCell from '@core/components/table/cells/VtsCollapsedListCell.vue'
import { createGlobalTestConfig } from '@core-test/create-global-test-config.ts'
import { mount, type VueWrapper } from '@vue/test-utils'

const ADDRESSES = ['10.0.0.1', '10.0.0.2', 'fe80::d1f2:8bff:fe6d:3be0']

function mountListCell(props: { items: string[]; capped?: boolean }) {
  return mount(VtsCollapsedListCell, { props, global: createGlobalTestConfig() })
}

function findItems(wrapper: VueWrapper) {
  return wrapper.findAll('.text').map(item => item.text())
}

it('shows its first item with the number of the other ones', () => {
  const wrapper = mountListCell({ items: ADDRESSES })

  expect(findItems(wrapper)).toEqual(['10.0.0.1'])
  expect(wrapper.get('button').text()).toBe('+2')
})

it('shows a single item without a button', () => {
  const wrapper = mountListCell({ items: ['10.0.0.1'] })

  expect(findItems(wrapper)).toEqual(['10.0.0.1'])
  expect(wrapper.find('button').exists()).toBe(false)
})

it('shows every item, expanded, once its button is clicked', async () => {
  const wrapper = mountListCell({ items: ADDRESSES })

  await wrapper.get('button').trigger('click')

  expect(findItems(wrapper)).toEqual(ADDRESSES)
  expect(wrapper.classes()).toContain('expanded')
})

it('goes back to its first item once the button of the expanded list is clicked', async () => {
  const wrapper = mountListCell({ items: ADDRESSES })
  await wrapper.get('button').trigger('click')

  await wrapper.get('button').trigger('click')

  expect(findItems(wrapper)).toEqual(['10.0.0.1'])
  expect(wrapper.classes()).not.toContain('expanded')
})

it('is capped only when asked to', () => {
  expect(mountListCell({ items: ADDRESSES, capped: true }).classes()).toContain('capped')
  expect(mountListCell({ items: ADDRESSES }).classes()).not.toContain('capped')
})
