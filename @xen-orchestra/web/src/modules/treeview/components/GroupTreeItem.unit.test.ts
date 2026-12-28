import GroupTreeItem from '@/modules/treeview/components/GroupTreeItem.vue'
import type { GroupBranch, TreeGroup } from '@/modules/treeview/types/tree.type.ts'
import { createVm } from '@/test/create-vm.ts'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { t } from '@/test/i18n.ts'
import VtsIcon from '@core/components/icon/VtsIcon.vue'
import UiCounter from '@core/components/ui/counter/UiCounter.vue'
import { defineTree } from '@core/packages/tree/define-tree.ts'
import { useTree } from '@core/packages/tree/use-tree.ts'
import { findTooltipContents } from '@core-test/find-tooltip-contents.ts'
import { getButton } from '@core-test/get-button.ts'
import { hover } from '@core-test/hover.ts'
import { mount } from '@vue/test-utils'

const group: TreeGroup = { id: 'group', label: 'Group', icon: 'fa:server' }

function mountGroup(overrides: Partial<TreeGroup> = {}) {
  const { nodes } = useTree(
    defineTree('groups', [{ ...group, ...overrides }], { discriminator: 'group' }, () =>
      defineTree('vms', [createVm()], { getLabel: 'name_label', discriminator: 'vm' })
    )
  )

  const branch = nodes.value[0] as GroupBranch

  const wrapper = mount(GroupTreeItem, {
    props: { branch },
    global: createGlobalTestConfig(),
  })

  return { wrapper, branch }
}

it('shows the label of its group', () => {
  const { wrapper } = mountGroup()

  expect(wrapper.text()).toBe(group.label)
})

it('shows the icon of its group in its label', () => {
  const { wrapper } = mountGroup()

  expect(wrapper.get('.label').getComponent(VtsIcon).props('name')).toBe(group.icon)
})

it('shows the counter of its group, with what it counts in a tooltip', () => {
  const { wrapper } = mountGroup({ counter: { value: 0, tooltip: 'Counted objects' } })

  const counter = wrapper.getComponent(UiCounter)

  expect(counter.props('value')).toBe(0)

  hover(counter.element)

  expect(findTooltipContents()).toEqual(['Counted objects'])
})

it('shows no counter for a group without one', () => {
  const { wrapper } = mountGroup()

  expect(wrapper.findComponent(UiCounter).exists()).toBe(false)
})

it('collapses its group when its label is clicked, and expands it back', async () => {
  const { wrapper, branch } = mountGroup()

  await wrapper.get('.label').trigger('click')

  expect(branch.isCollapsed).toBe(true)

  await wrapper.get('.label').trigger('click')

  expect(branch.isCollapsed).toBe(false)
})

it('collapses its group when its toggle is clicked', async () => {
  const { wrapper, branch } = mountGroup()

  await getButton(wrapper, t('action:close')).trigger('click')

  expect(branch.isCollapsed).toBe(true)
})
