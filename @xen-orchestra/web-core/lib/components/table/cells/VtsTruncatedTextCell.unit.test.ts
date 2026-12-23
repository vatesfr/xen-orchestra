import VtsTruncatedTextCell from '@core/components/table/cells/VtsTruncatedTextCell.vue'
import type { hasEllipsis as measureEllipsis } from '@core/utils/has-ellipsis.util.ts'
import { createGlobalTestConfig } from '@core-test/create-global-test-config.ts'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import type { useResizeObserver } from '@vueuse/core'

const { hasEllipsis } = vi.hoisted(() => ({ hasEllipsis: vi.fn<typeof measureEllipsis>() }))

vi.mock(import('@core/utils/has-ellipsis.util.ts'), () => ({ hasEllipsis }))

beforeEach(() => {
  hasEllipsis.mockReset()
  hasEllipsis.mockReturnValue(true)
})

// A browser measures an observed element once it is mounted, which happy-dom does not
vi.mock(import('@vueuse/core'), async importOriginal => {
  const { onMounted } = await import('vue')

  return {
    ...(await importOriginal()),
    useResizeObserver: ((_target: unknown, callback: ResizeObserverCallback) => {
      onMounted(() => callback([], {} as ResizeObserver))
    }) as unknown as typeof useResizeObserver,
  }
})

function mountTruncatedTextCell(content: string) {
  return mount(VtsTruncatedTextCell, {
    props: { content },
    global: createGlobalTestConfig(),
  })
}

function isExpanded(wrapper: VueWrapper) {
  return wrapper.get('.vts-truncated-text-cell').classes('expanded')
}

it('expands its text when its button is clicked', async () => {
  const wrapper = mountTruncatedTextCell('First description')
  await flushPromises()

  await wrapper.get('button').trigger('click')

  expect(isExpanded(wrapper)).toBe(true)
})

it('collapses its text when it is given another text, as when its row shows another item', async () => {
  const wrapper = mountTruncatedTextCell('First description')
  await flushPromises()
  await wrapper.get('button').trigger('click')

  await wrapper.setProps({ content: 'Second description' })
  await flushPromises()

  expect(isExpanded(wrapper)).toBe(false)
  expect(wrapper.find('button').exists()).toBe(true)
})

it('measures another text without its button, which takes room from the text', async () => {
  const wrapper = mountTruncatedTextCell('First description')
  await flushPromises()

  const isButtonShownWhenMeasured: boolean[] = []

  hasEllipsis.mockImplementation(() => {
    isButtonShownWhenMeasured.push(wrapper.find('button').exists())

    return false
  })

  await wrapper.setProps({ content: 'Short' })
  await flushPromises()

  expect(isButtonShownWhenMeasured).toEqual([false])
  expect(wrapper.find('button').exists()).toBe(false)
})
