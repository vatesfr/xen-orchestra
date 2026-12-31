import VtsTable from '@core/components/table/VtsTable.vue'
import { createGlobalTestConfig } from '@core-test/create-global-test-config.ts'
import { notifyResize, stubResizeObserver } from '@core-test/resize-observer.ts'
import { mount } from '@vue/test-utils'
import { h, nextTick } from 'vue'

const AVAILABLE_WIDTH = 500

let tableWidth = AVAILABLE_WIDTH

async function mountTable() {
  const wrapper = mount(VtsTable, {
    props: { sticky: 'right' },
    slots: { default: () => h('tbody') },
    global: createGlobalTestConfig(),
  })

  await nextTick()

  return {
    container: wrapper.get('.vts-table'),
    scroller: wrapper.get('.wrapper'),
    table: wrapper.get('table'),
  }
}

async function resizeTable(element: Element, newTableWidth: number) {
  tableWidth = newTableWidth
  notifyResize(element)

  await nextTick()
}

beforeEach(() => {
  tableWidth = AVAILABLE_WIDTH
  stubResizeObserver()
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(function (this: HTMLElement) {
    return this.matches('.wrapper') ? AVAILABLE_WIDTH : tableWidth
  })
  vi.spyOn(Element.prototype, 'scrollWidth', 'get').mockImplementation(() => tableWidth)
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

it('scrolls sideways a table wider than the available width', async () => {
  const { container, scroller } = await mountTable()

  await resizeTable(scroller.element, AVAILABLE_WIDTH + 1)

  expect(scroller.classes()).toContain('scrollable')
  expect(container.classes()).toContain('sticky--right')
})

it('stops scrolling sideways once the table fits', async () => {
  const { container, scroller } = await mountTable()

  await resizeTable(scroller.element, AVAILABLE_WIDTH + 1)
  await resizeTable(scroller.element, AVAILABLE_WIDTH)

  expect(scroller.classes()).not.toContain('scrollable')
  expect(container.classes()).not.toContain('sticky--right')
})

it('follows the width of the table when the available width does not change', async () => {
  const { scroller, table } = await mountTable()

  await resizeTable(table.element, AVAILABLE_WIDTH + 200)

  expect(scroller.classes()).toContain('scrollable')
})

it('tells that columns are hidden again when a table scrolled to its end gets wider', async () => {
  const { container, scroller, table } = await mountTable()

  await resizeTable(table.element, AVAILABLE_WIDTH + 200)
  scroller.element.scrollLeft = 200
  await scroller.trigger('scroll')

  expect(container.classes()).toContain('stuck--right')

  await resizeTable(table.element, AVAILABLE_WIDTH + 400)

  expect(container.classes()).not.toContain('stuck--right')
})
