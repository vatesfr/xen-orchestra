import { useCollapseOnOverflow } from '@core/composables/collapse-on-overflow.composable.ts'
import { mountComposable } from '@core-test/mount-composable.ts'
import { flushPromises } from '@vue/test-utils'

const MENU_WIDTH = 40

let notifyResize: () => void

let getCollapsedCount = () => 0

class ManualResizeObserver {
  constructor(callback: ResizeObserverCallback) {
    notifyResize = () => callback([], this as unknown as ResizeObserver)
  }

  observe() {}

  unobserve() {}

  disconnect() {}
}

async function resize(change?: () => void) {
  change?.()
  notifyResize()
  await flushPromises()
}

async function mountCollapse(
  container: object,
  content: object,
  maxCollapsedCount: () => number,
  options?: { followContentWidth?: boolean }
) {
  const { wrapper } = mountComposable(() =>
    useCollapseOnOverflow(
      container as unknown as HTMLElement,
      content as unknown as HTMLElement,
      maxCollapsedCount,
      options
    )
  )

  getCollapsedCount = () => wrapper.vm.collapsedCount

  await resize()

  return wrapper
}

function createItemsLayout(itemWidths: number[], availableWidth: number) {
  const layout = { itemWidths, availableWidth }

  const content = {
    get scrollWidth() {
      const collapsedCount = getCollapsedCount()
      const inlineWidths = layout.itemWidths.slice(0, layout.itemWidths.length - collapsedCount)

      return inlineWidths.reduce((sum, width) => sum + width, 0) + (collapsedCount > 0 ? MENU_WIDTH : 0)
    },
  }

  const container = {
    get clientWidth() {
      return layout.availableWidth
    },
    get scrollWidth() {
      return Math.max(layout.availableWidth, content.scrollWidth)
    },
  }

  return { layout, container, content }
}

async function mountItems(itemWidths: number[], availableWidth: number) {
  const { layout, container, content } = createItemsLayout(itemWidths, availableWidth)

  const wrapper = await mountCollapse(container, content, () => layout.itemWidths.length, { followContentWidth: true })

  return { layout, wrapper }
}

describe('useCollapseOnOverflow', () => {
  beforeEach(() => {
    vi.stubGlobal('ResizeObserver', ManualResizeObserver)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('collapses the last items until the content fits', async () => {
    const { wrapper } = await mountItems([100, 100, 100], 250)

    expect(wrapper.vm.collapsedCount).toBe(1)
  })

  it('shows the items again when the container grows back', async () => {
    const { layout, wrapper } = await mountItems([100, 100, 100], 350)

    await resize(() => (layout.availableWidth = 150))

    expect(wrapper.vm.collapsedCount).toBe(2)

    await resize(() => (layout.availableWidth = 350))

    expect(wrapper.vm.collapsedCount).toBe(0)
  })

  it('shows an item again when the item before it shrinks back', async () => {
    const { layout, wrapper } = await mountItems([100, 100], 240)

    await resize(() => (layout.itemWidths = [160, 100]))

    expect(wrapper.vm.collapsedCount).toBe(1)

    await resize(() => (layout.itemWidths = [100, 100]))

    expect(wrapper.vm.collapsedCount).toBe(0)
  })

  it('shows all the items again when one of them shrank while collapsed', async () => {
    const { layout, wrapper } = await mountItems([100, 100], 240)

    await resize(() => (layout.itemWidths = [160, 100]))
    await resize(() => (layout.availableWidth = 150))

    expect(wrapper.vm.collapsedCount).toBe(2)

    await resize(() => {
      layout.itemWidths = [100, 100]
      layout.availableWidth = 240
    })

    expect(wrapper.vm.collapsedCount).toBe(0)
  })

  it('expands again when the content is the container itself', async () => {
    const TEXT_WIDTH = 400

    const layout = { availableWidth: 600 }

    const element = {
      get clientWidth() {
        return layout.availableWidth
      },
      get scrollWidth() {
        return getCollapsedCount() > 0 ? layout.availableWidth : Math.max(layout.availableWidth, TEXT_WIDTH)
      },
    }

    const wrapper = await mountCollapse(element, element, () => 1)

    await resize(() => (layout.availableWidth = 200))

    expect(wrapper.vm.collapsedCount).toBe(1)

    await resize(() => (layout.availableWidth = 600))

    expect(wrapper.vm.collapsedCount).toBe(0)
  })
})
