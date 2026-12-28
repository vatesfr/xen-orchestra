import VtsTableBody from '@core/components/table/VtsTableBody.vue'
import UiTableCell from '@core/components/ui/table-cell/UiTableCell.vue'
import type { CollectionItemId } from '@core/packages/collection'
import { mountWithSetup } from '@core-test/mount-with-setup.ts'
import { notifyResize, stubResizeObserver } from '@core-test/resize-observer.ts'
import { flushPromises, type VueWrapper } from '@vue/test-utils'
import type { Window as HappyDomWindow } from 'happy-dom'
import { defineComponent, h, nextTick, type Ref, ref, shallowRef, type VNode } from 'vue'

const ROW_HEIGHT = 50

const VIEWPORT_HEIGHT = 500

const LONGEST_TABLE_RENDERED_WHOLE = 48

let heightAboveTable = 0

let scrolledHeight = 0

let availableWidth = 0

const CONTENT_WIDTHS: Record<string, number> = { name: 300, 'one tag': 100.6, 'several tags': 150.9, size: 80 }

function getColumnWidth(cell: HTMLElement) {
  const columnIndex = Array.from(cell.parentElement?.children ?? []).indexOf(cell)

  const contentWidths = Array.from(
    cell.closest('tbody')?.children ?? [],
    row => CONTENT_WIDTHS[row.children[columnIndex]?.textContent ?? ''] ?? 0
  )

  return Math.max(...contentWidths)
}

function layOutRows(rowHeight: number, doubleHeightItem?: string) {
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    if (this.tagName === 'TBODY') {
      return new DOMRect(0, heightAboveTable - scrolledHeight, availableWidth, this.children.length * rowHeight)
    }

    const height = this.tagName === 'TR' && this.textContent === doubleHeightItem ? 2 * rowHeight : rowHeight

    return new DOMRect(0, 0, this.tagName === 'TD' ? getColumnWidth(this) : availableWidth, height)
  })
}

async function layOutTable() {
  await nextTick()
  notifyResize()
  await flushPromises()
}

async function scrollTo(height: number) {
  scrolledHeight = height
  window.dispatchEvent(new Event('scroll'))

  await layOutTable()
}

async function resizeTableTo(width: number) {
  availableWidth = width

  await layOutTable()
}

function createItems(count: number) {
  return Array.from({ length: count }, (_, index) => `item ${index}`)
}

type TaggedItem = { id: number; tags: string }

function createTaggedItems(count: number): TaggedItem[] {
  return Array.from({ length: count }, (_, index) => ({ id: index, tags: index < 50 ? 'one tag' : 'several tags' }))
}

function renderRow(item: string) {
  return h('tr', h('td', item))
}

const ExpandableRow = defineComponent({
  props: {
    item: {
      type: String,
      required: true,
    },
  },
  setup(props) {
    const isExpanded = ref(false)

    return () =>
      h(
        'tr',
        { onClick: () => (isExpanded.value = true) },
        h('td', isExpanded.value ? `${props.item} expanded` : props.item)
      )
  },
})

function renderRowWithDetails(item: string) {
  return [h('tr', h('td', item)), h('tr', h('td', `${item} details`))]
}

function renderExpandableRow(item: string) {
  return h(ExpandableRow, { item })
}

function renderRowWithFlexibleName({ tags }: TaggedItem) {
  return h('tr', [h(UiTableCell, { flexible: true }, () => 'name'), h(UiTableCell, () => tags)])
}

function renderRowWithName({ tags }: TaggedItem) {
  return h('tr', [h(UiTableCell, () => 'name'), h(UiTableCell, () => tags)])
}

async function mountTableBody<TItem>(
  items: Ref<TItem[]>,
  getItemId: (item: TItem) => CollectionItemId,
  renderItemRow: (item: TItem) => VNode | VNode[]
) {
  const wrapper = mountWithSetup(
    () => () =>
      h('table', [
        h(
          VtsTableBody,
          { items: items.value, getItemId: (item: unknown) => getItemId(item as TItem) },
          { default: ({ item }: { item: TItem }) => renderItemRow(item) }
        ),
      ]),
    { attachTo: document.body }
  )

  await layOutTable()

  return wrapper
}

function mountBody(items: Ref<string[]>, renderItemRow: (item: string) => VNode | VNode[] = renderRow) {
  return mountTableBody(items, item => item, renderItemRow)
}

function mountTaggedBody(items: Ref<TaggedItem[]>, renderItemRow: (item: TaggedItem) => VNode) {
  return mountTableBody(items, item => item.id, renderItemRow)
}

function mountBodyOf(itemCount: number) {
  return mountBody(shallowRef(createItems(itemCount)))
}

function getRenderedItems(wrapper: VueWrapper) {
  return wrapper.findAll('td').map(cell => cell.text())
}

function getSpacerHeights(wrapper: VueWrapper) {
  return wrapper.findAll('tr[aria-hidden="true"]').map(spacer => (spacer.element as HTMLElement).style.height)
}

function getKeptColumnWidths(wrapper: VueWrapper) {
  return wrapper.findAll('tr[aria-hidden="true"] > td').map(cell => (cell.element as HTMLElement).style.minWidth)
}

function getPreferredWidths(wrapper: VueWrapper) {
  return wrapper
    .findAll('tr[aria-hidden="true"] > td > div')
    .map(cell => (cell.element as HTMLElement).style.gridTemplateColumns)
}

describe('VtsTableBody', () => {
  beforeEach(() => {
    heightAboveTable = 0
    scrolledHeight = 0
    availableWidth = 1000
    ;(window as unknown as HappyDomWindow).happyDOM.setViewport({ height: VIEWPORT_HEIGHT })
    layOutRows(ROW_HEIGHT)
    stubResizeObserver()
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  describe('in a short table', () => {
    it('renders every row', async () => {
      const wrapper = await mountBodyOf(LONGEST_TABLE_RENDERED_WHOLE)

      expect(getRenderedItems(wrapper)).toEqual(createItems(LONGEST_TABLE_RENDERED_WHOLE))
      expect(getSpacerHeights(wrapper)).toEqual([])
    })

    it('renders the rows of the new items when they change', async () => {
      const items = shallowRef(['first', 'second'])
      const wrapper = await mountBody(items)

      items.value = ['third']
      await nextTick()

      expect(getRenderedItems(wrapper)).toEqual(['third'])
    })

    it('keeps the state of a row with its item when the items move', async () => {
      const items = shallowRef(['first', 'second'])
      const wrapper = await mountBody(items, renderExpandableRow)

      await wrapper.get('tr').trigger('click')

      items.value = ['zeroth', 'first', 'second']
      await nextTick()

      expect(getRenderedItems(wrapper)).toEqual(['zeroth', 'first expanded', 'second'])
    })

    it('keeps no column width', async () => {
      const wrapper = await mountTaggedBody(
        shallowRef(createTaggedItems(LONGEST_TABLE_RENDERED_WHOLE)),
        renderRowWithFlexibleName
      )

      expect(getKeptColumnWidths(wrapper)).toEqual([])
    })
  })

  describe('in a long table', () => {
    it('renders only the rows on screen and a few after them, and keeps the height of the others', async () => {
      const wrapper = await mountBodyOf(1000)

      expect(getRenderedItems(wrapper)).toEqual(createItems(20))
      expect(getSpacerHeights(wrapper)).toEqual(['49000px'])
    })

    it('renders the rows reached by scrolling, with a few before and after them', async () => {
      const wrapper = await mountBodyOf(1000)

      await scrollTo(5000)

      expect(getRenderedItems(wrapper)).toEqual(createItems(120).slice(90))
      expect(getSpacerHeights(wrapper)).toEqual(['4500px', '44000px'])
    })

    it('renders the last rows at the end of the list', async () => {
      const wrapper = await mountBodyOf(1000)

      await scrollTo(1000 * ROW_HEIGHT - VIEWPORT_HEIGHT)

      expect(getRenderedItems(wrapper)).toEqual(createItems(1000).slice(980))
      expect(getSpacerHeights(wrapper)).toEqual(['49000px'])
    })

    it('renders no row once scrolled past the table', async () => {
      const wrapper = await mountBodyOf(1000)

      await scrollTo(1000 * ROW_HEIGHT + 20 * ROW_HEIGHT)

      expect(getRenderedItems(wrapper)).toEqual([])
      expect(getSpacerHeights(wrapper)).toEqual(['50000px'])
    })

    it('renders no row while the table is further down the page, then its first rows once reached', async () => {
      heightAboveTable = 2000

      const wrapper = await mountBodyOf(1000)

      expect(getRenderedItems(wrapper)).toEqual([])
      expect(getSpacerHeights(wrapper)).toEqual(['50000px'])

      await scrollTo(2000)

      expect(getRenderedItems(wrapper)).toEqual(createItems(20))
    })

    it('keeps the rows that stay around the screen while scrolling', async () => {
      const wrapper = await mountBodyOf(1000)
      const findRowOf = (item: string) => wrapper.findAll('tr').find(row => row.text() === item)?.element

      await scrollTo(5000)

      const row = findRowOf('item 100')

      await scrollTo(5000 + 2 * ROW_HEIGHT)

      expect(row).toBeDefined()
      expect(findRowOf('item 100')).toBe(row)
    })

    it('renders the rows of the new items when they change', async () => {
      const items = shallowRef(createItems(1000))
      const wrapper = await mountBody(items)

      items.value = createItems(1000).reverse()
      await nextTick()

      expect(getRenderedItems(wrapper)).toEqual(createItems(1000).reverse().slice(0, 20))
    })

    it('renders its first rows only, without the height of the others, until it is displayed', async () => {
      layOutRows(0)

      const wrapper = await mountBodyOf(1000)

      expect(getRenderedItems(wrapper)).toEqual(createItems(24))
      expect(getSpacerHeights(wrapper)).toEqual([])
    })

    it('measures only the rows on screen again once the table width changes', async () => {
      layOutRows(ROW_HEIGHT, 'item 0')
      const wrapper = await mountBodyOf(1000)

      await scrollTo(5000)
      layOutRows(2 * ROW_HEIGHT)
      await resizeTableTo(800)

      expect(getRenderedItems(wrapper)).toEqual(createItems(109).slice(84))
      expect(getSpacerHeights(wrapper)).toEqual(['4250px', '45050px'])
    })

    it('keeps the row reached by scrolling once most of the rows measured have another height', async () => {
      const wrapper = await mountBodyOf(1000)

      layOutRows(2 * ROW_HEIGHT)
      await scrollTo(25000)

      expect(getRenderedItems(wrapper)).toContain('item 500')
    })

    it('measures the rows of an item as a whole when it has several', async () => {
      const wrapper = await mountBody(shallowRef(createItems(1000)), renderRowWithDetails)

      expect(getRenderedItems(wrapper)).toEqual(createItems(15).flatMap(item => [item, `${item} details`]))
      expect(getSpacerHeights(wrapper)).toEqual(['98500px'])
    })

    it('uses the height measured for each row', async () => {
      layOutRows(ROW_HEIGHT, 'item 0')
      const wrapper = await mountBodyOf(1000)

      await scrollTo(5000)

      expect(getRenderedItems(wrapper)).toEqual(createItems(119).slice(89))
      expect(getSpacerHeights(wrapper)).toEqual(['4500px', '44050px'])
    })

    it('keeps each column as wide as its widest rows so far, except the flexible one', async () => {
      const wrapper = await mountTaggedBody(shallowRef(createTaggedItems(1000)), renderRowWithFlexibleName)

      expect(getKeptColumnWidths(wrapper)).toEqual(['0px', '100.6px'])

      await scrollTo(5000)

      expect(getKeptColumnWidths(wrapper)).toEqual(['0px', '150.9px'])

      await scrollTo(0)

      expect(getKeptColumnWidths(wrapper)).toEqual(['0px', '150.9px'])
    })

    it('lets the flexible column shrink from its current width, so the others do not take its space', async () => {
      const wrapper = await mountTaggedBody(shallowRef(createTaggedItems(1000)), renderRowWithFlexibleName)

      expect(getPreferredWidths(wrapper)).toEqual(['minmax(0, 300px)'])
    })

    it('keeps the width of the columns of the rows on screen only, once the table gets narrower', async () => {
      const wrapper = await mountTaggedBody(shallowRef(createTaggedItems(1000)), renderRowWithFlexibleName)

      await scrollTo(5000)
      await scrollTo(0)
      await resizeTableTo(800)

      expect(getKeptColumnWidths(wrapper)).toEqual(['0px', '100.6px'])
    })

    it('keeps the width of the columns once the table gets wider', async () => {
      const wrapper = await mountTaggedBody(shallowRef(createTaggedItems(1000)), renderRowWithFlexibleName)

      await scrollTo(5000)
      await scrollTo(0)
      await resizeTableTo(1200)

      expect(getKeptColumnWidths(wrapper)).toEqual(['0px', '150.9px'])
    })

    it('keeps the width of the columns of a table reached by scrolling', async () => {
      heightAboveTable = 2000

      const wrapper = await mountTaggedBody(shallowRef(createTaggedItems(1000)), renderRowWithFlexibleName)

      expect(getKeptColumnWidths(wrapper)).toEqual([])

      await scrollTo(2000)
      await layOutTable()

      expect(getKeptColumnWidths(wrapper)).toEqual(['0px', '100.6px'])
    })

    it('keeps the width of the columns left on screen only, once a column is removed', async () => {
      const hasTags = shallowRef(true)

      const wrapper = await mountTaggedBody(shallowRef(createTaggedItems(1000)), ({ tags }) =>
        h('tr', [
          h(UiTableCell, { flexible: true }, () => 'name'),
          hasTags.value ? h(UiTableCell, () => tags) : undefined,
          h(UiTableCell, () => 'size'),
        ])
      )

      expect(getKeptColumnWidths(wrapper)).toEqual(['0px', '100.6px', '80px'])

      hasTags.value = false
      await layOutTable()
      await layOutTable()

      expect(getKeptColumnWidths(wrapper)).toEqual(['0px', '80px'])
    })

    it('keeps no column width without a flexible column', async () => {
      const wrapper = await mountTaggedBody(shallowRef(createTaggedItems(1000)), renderRowWithName)

      expect(getKeptColumnWidths(wrapper)).toEqual([])
    })

    it('keeps no column width once the table gets short', async () => {
      const items = shallowRef(createTaggedItems(1000))
      const wrapper = await mountTaggedBody(items, renderRowWithFlexibleName)

      items.value = createTaggedItems(LONGEST_TABLE_RENDERED_WHOLE)
      await layOutTable()

      expect(getKeptColumnWidths(wrapper)).toEqual([])
    })
  })
})
