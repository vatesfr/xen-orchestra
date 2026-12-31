import VtsTagCell from '@core/components/table/cells/VtsTagCell.vue'
import { createGlobalTestConfig } from '@core-test/create-global-test-config.ts'
import { mount } from '@vue/test-utils'

function mountTagCell(props: { fixedWidth?: boolean } = {}) {
  return mount(VtsTagCell, {
    props: { tag: ['web', 'db'], accent: 'info', ...props },
    global: createGlobalTestConfig(),
  })
}

it('is capped by default', () => {
  const wrapper = mountTagCell()

  expect(wrapper.classes()).toContain('capped')
  expect(wrapper.classes()).not.toContain('fixed-width')
})

it('keeps a fixed width instead when asked to', () => {
  const wrapper = mountTagCell({ fixedWidth: true })

  expect(wrapper.classes()).toContain('fixed-width')
  expect(wrapper.classes()).not.toContain('capped')
})
