import { useTreeStickyParents } from '@core/composables/tree-sticky-parents.composable.ts'
import { defineTree } from '@core/packages/tree/define-tree.ts'
import { useTree } from '@core/packages/tree/use-tree.ts'
import { mountWithSetupResult } from '@core-test/mount-with-setup.ts'
import { flushPromises } from '@vue/test-utils'
import { h, useTemplateRef } from 'vue'

const ITEM_HEIGHT = 10

const pools = [
  {
    id: 'pool-1',
    label: 'Pool 1',
    hosts: [
      {
        id: 'host-1',
        label: 'Host 1',
        vms: [
          { id: 'vm-1', label: 'VM 1' },
          { id: 'vm-2', label: 'VM 2' },
        ],
      },
      { id: 'host-2', label: 'Host 2', vms: [{ id: 'vm-3', label: 'VM 3' }] },
    ],
  },
  { id: 'pool-2', label: 'Pool 2', hosts: [{ id: 'host-3', label: 'Host 3', vms: [{ id: 'vm-4', label: 'VM 4' }] }] },
]

async function mountTree({ listOffset }: { listOffset?: number } = {}) {
  const { flatNodes, collapsedIds } = useTree(
    defineTree('pools', pools, pool => defineTree('hosts', pool.hosts, host => defineTree('vms', host.vms)))
  )

  const { wrapper, result: stickyParents } = mountWithSetupResult(() => ({
    result: useTreeStickyParents(useTemplateRef<HTMLElement>('scroller'), flatNodes, {
      itemHeight: ITEM_HEIGHT,
      listOffset,
    }),
    render: () => h('div', { ref: 'scroller' }),
  }))

  await flushPromises()

  const scroller = wrapper.get<HTMLElement>('div')

  async function scrollTo(scrollTop: number) {
    scroller.element.scrollTop = scrollTop
    await scroller.trigger('scroll')
  }

  async function collapse(id: string) {
    collapsedIds.value.add(id)
    await flushPromises()
  }

  async function replaceCollapsed(ids: string[]) {
    collapsedIds.value = new Set(ids)
    await flushPromises()
  }

  function getStickyParents() {
    return stickyParents.value.map(({ item, offset }) => [item.node.dataId, offset])
  }

  return { scroller, scrollTo, collapse, replaceCollapsed, getStickyParents }
}

describe('useTreeStickyParents', () => {
  it('has no sticky parent while the list is not scrolled', async () => {
    const { getStickyParents } = await mountTree()

    expect(getStickyParents()).toEqual([])
  })

  it('stacks the parents of the first visible row', async () => {
    const { scrollTo, getStickyParents } = await mountTree()

    await scrollTo(15)

    expect(getStickyParents()).toEqual([
      ['pool-1', 0],
      ['host-1', 10],
    ])
  })

  it('pushes a parent up when its last child leaves', async () => {
    const { scrollTo, getStickyParents } = await mountTree()

    await scrollTo(25)

    expect(getStickyParents()).toEqual([
      ['pool-1', 0],
      ['host-1', 5],
    ])

    await scrollTo(55)

    expect(getStickyParents()).toEqual([['pool-1', -5]])
  })

  it('replaces a parent with the next one of the same level', async () => {
    const { scrollTo, getStickyParents } = await mountTree()

    await scrollTo(31)

    expect(getStickyParents()).toEqual([
      ['pool-1', 0],
      ['host-2', 10],
    ])
  })

  it('does not stack a collapsed parent', async () => {
    const { scrollTo, collapse, getStickyParents } = await mountTree()

    await collapse('pools.hosts.host-1')
    await scrollTo(5)

    expect(getStickyParents()).toEqual([['pool-1', 0]])
  })

  it('only stacks the parents once the space above the list is scrolled', async () => {
    const { scrollTo, getStickyParents } = await mountTree({ listOffset: 4 })

    await scrollTo(4)

    expect(getStickyParents()).toEqual([])

    await scrollTo(5)

    expect(getStickyParents()).toEqual([
      ['pool-1', 0],
      ['host-1', 10],
    ])
  })

  it.each([
    { id: 'pools.pool-1', listOffset: 0, scrollTop: 0 },
    { id: 'pools.hosts.host-2', listOffset: 0, scrollTop: 30 },
    { id: 'pools.hosts.host-2', listOffset: 4, scrollTop: 34 },
  ])(
    'scrolls to $id at its sticky place when it is collapsed, with a list offset of $listOffset',
    async ({ id, listOffset, scrollTop }) => {
      const { scroller, scrollTo, collapse } = await mountTree({ listOffset })

      await scrollTo(listOffset + 31)
      await collapse(id)

      expect(scroller.element.scrollTop).toBe(scrollTop)
    }
  )

  it('does not scroll when a parent that is not sticky is collapsed', async () => {
    const { scroller, scrollTo, collapse } = await mountTree()

    await scrollTo(31)
    await collapse('pools.pool-2')

    expect(scroller.element.scrollTop).toBe(31)
  })

  it('does not scroll when the collapsed nodes are replaced', async () => {
    const { scroller, scrollTo, replaceCollapsed } = await mountTree()

    await scrollTo(31)
    await replaceCollapsed(['pools.hosts.host-2'])

    expect(scroller.element.scrollTop).toBe(31)
  })
})
