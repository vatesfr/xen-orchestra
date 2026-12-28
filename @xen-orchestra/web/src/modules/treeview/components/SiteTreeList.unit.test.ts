import GroupTreeItem from '@/modules/treeview/components/GroupTreeItem.vue'
import SiteTreeList from '@/modules/treeview/components/SiteTreeList.vue'
import SiteTreeStickyParents from '@/modules/treeview/components/SiteTreeStickyParents.vue'
import type { TreeGroup } from '@/modules/treeview/types/tree.type.ts'
import type { FrontXoVm } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import { createVm } from '@/test/create-vm.ts'
import { t } from '@/test/i18n.ts'
import { mountWithSetup } from '@/test/mount-with-setup.ts'
import type { TreeNodeDefinition } from '@core/packages/tree/types.ts'
import { defineTree } from '@core/packages/tree/define-tree.ts'
import { useTree } from '@core/packages/tree/use-tree.ts'
import { getButton } from '@core-test/get-button.ts'
import { flushPromises } from '@vue/test-utils'
import { h, type MaybeRefOrGetter, ref } from 'vue'

const poolGroup: TreeGroup = { id: 'pool-group', label: 'Restricted pool', icon: 'fa:city' }

const hostGroup: TreeGroup = { id: 'host-group', label: 'Restricted host', icon: 'fa:server' }

const vms = ['vm-1', 'vm-2', 'vm-3'].map(id => createVm({ id: id as FrontXoVm['id'] }))

function defineVmTree() {
  return defineTree('vms', vms, { getLabel: 'name_label', discriminator: 'vm' })
}

function defineHostTree() {
  return defineTree('hosts', [hostGroup], { discriminator: 'group' }, () => defineVmTree())
}

async function mountList(definitions: MaybeRefOrGetter<TreeNodeDefinition[]>) {
  const { flatNodes } = useTree(definitions)

  const wrapper = mountWithSetup(() => () => h(SiteTreeList, { items: flatNodes.value }), { attachTo: document.body })

  await flushPromises()

  return wrapper
}

async function mountScrolledList(scrollTop: number) {
  const wrapper = await mountList(defineTree('pools', [poolGroup], { discriminator: 'group' }, () => defineHostTree()))

  const list = wrapper.get<HTMLElement>('.site-tree-list')

  list.element.scrollTop = scrollTop
  await list.trigger('scroll')

  const stickyParents = wrapper.getComponent(SiteTreeStickyParents)

  return {
    list,
    stickyParents,
    getStickyLabels: () => stickyParents.findAllComponents(GroupTreeItem).map(item => item.text()),
  }
}

it('keeps the parents of the first visible VM at the top', async () => {
  const { getStickyLabels } = await mountScrolledList(40)

  expect(getStickyLabels()).toEqual([poolGroup.label, hostGroup.label])
})

it('keeps the parents at the top out of the keyboard navigation', async () => {
  const { stickyParents } = await mountScrolledList(40)

  expect(getButton(stickyParents, t('action:close')).element.tabIndex).toBe(-1)
})

it('does not keep the focus in the parents at the top', async () => {
  const { stickyParents } = await mountScrolledList(40)

  getButton(stickyParents, t('action:close')).element.focus()

  expect(document.activeElement).toBe(document.body)
})

it('goes back to a parent when it is collapsed from the top of the list', async () => {
  const { list, stickyParents, getStickyLabels } = await mountScrolledList(40)

  await getButton(stickyParents, t('action:close')).trigger('click')
  await flushPromises()

  expect(list.element.scrollTop).toBe(stickyParents.props('listOffset'))
  expect(getStickyLabels()).toEqual([])
})

it('keeps the focus on the toggle of a parent when it is collapsed and expanded', async () => {
  const { list } = await mountScrolledList(0)

  const rowId = list.get('[data-row-id]').attributes('data-row-id')

  const getToggle = (label: string) => getButton(list.get(`[data-row-id="${rowId}"]`), label).element

  getToggle(t('action:close')).focus()

  getToggle(t('action:close')).click()
  await flushPromises()

  expect(document.activeElement).toBe(getToggle(t('action:open')))

  getToggle(t('action:open')).click()
  await flushPromises()

  expect(document.activeElement).toBe(getToggle(t('action:close')))
})

it('keeps the focus on a VM when it moves under a host', async () => {
  const isOnHost = ref(false)

  const wrapper = await mountList(() =>
    defineTree('pools', [poolGroup], { discriminator: 'group' }, (): TreeNodeDefinition[] =>
      isOnHost.value ? defineHostTree() : defineVmTree()
    )
  )

  const getVmLink = () => wrapper.get<HTMLElement>(`[data-row-id="${vms[0].id}"] a`).element

  getVmLink().focus()

  isOnHost.value = true
  await flushPromises()

  expect(document.activeElement).toBe(getVmLink())
})
