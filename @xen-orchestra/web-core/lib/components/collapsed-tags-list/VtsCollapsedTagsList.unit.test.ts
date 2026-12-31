import VtsCollapsedTagsList from '@core/components/collapsed-tags-list/VtsCollapsedTagsList.vue'
import VtsTag from '@core/components/tag/VtsTag.vue'
import type { useCollapseOnOverflow } from '@core/composables/collapse-on-overflow.composable.ts'
import { createGlobalTestConfig } from '@core-test/create-global-test-config.ts'
import { mount, type VueWrapper } from '@vue/test-utils'
import { h } from 'vue'

const { collapsedCount, resetCollapsedCount } = await vi.hoisted(async () => {
  const { ref } = await import('vue')

  return { collapsedCount: ref(0), resetCollapsedCount: vi.fn() }
})

vi.mock(import('@core/composables/collapse-on-overflow.composable.ts'), () => ({
  useCollapseOnOverflow: (() => ({
    collapsedCount,
    reset: resetCollapsedCount,
  })) as unknown as typeof useCollapseOnOverflow,
}))

beforeEach(() => {
  collapsedCount.value = 0
  resetCollapsedCount.mockReset()
})

function mountTagsList({ tags = ['web', 'db', 'cache'], expanded = false } = {}) {
  return mount(VtsCollapsedTagsList, {
    props: { tags, accent: 'brand', expanded },
    slots: {
      more: ({ hiddenTags }: { hiddenTags: string[] }) => h('span', { class: 'more' }, hiddenTags.join(', ')),
    },
    global: createGlobalTestConfig(),
  })
}

function findTags(wrapper: VueWrapper) {
  return wrapper.findAllComponents(VtsTag).map(tag => tag.props('value'))
}

it('lists all its tags when they fit', () => {
  const wrapper = mountTagsList()

  expect(findTags(wrapper)).toEqual(['web', 'db', 'cache'])
  expect(wrapper.find('.more').exists()).toBe(false)
})

it('gives the tags that do not fit to its more slot', () => {
  collapsedCount.value = 2
  const wrapper = mountTagsList()

  expect(findTags(wrapper)).toEqual(['web'])
  expect(wrapper.get('.more').text()).toBe('db, cache')
})

it('lists all its tags and its more slot once expanded', () => {
  collapsedCount.value = 2
  const wrapper = mountTagsList({ expanded: true })

  expect(findTags(wrapper)).toEqual(['web', 'db', 'cache'])
  expect(wrapper.find('.more').exists()).toBe(true)
})

it('measures its tags again when they change', async () => {
  const wrapper = mountTagsList()

  await wrapper.setProps({ tags: ['web'] })

  expect(resetCollapsedCount).toHaveBeenCalledOnce()
})
