import VmTreeItem from '@/modules/treeview/components/VmTreeItem.vue'
import type { VmLeaf } from '@/modules/treeview/types/tree.type.ts'
import type { FrontXoVm } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import { createVm } from '@/test/create-vm.ts'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { currentUserMock } from '@/test/mock-xo-current-user.ts'
import VtsActionsMenu from '@core/components/menu/VtsActionsMenu.vue'
import { defineTree } from '@core/packages/tree/define-tree.ts'
import { useTree } from '@core/packages/tree/use-tree.ts'
import { VM_OPERATIONS } from '@vates/types'
import { mount } from '@vue/test-utils'

function mountVmTreeItem(vm: FrontXoVm) {
  const { nodes } = useTree(defineTree('vms', [vm], { getLabel: 'name_label', discriminator: 'vm' }))

  const leaf = nodes.value[0] as VmLeaf

  return mount(VmTreeItem, {
    props: { leaf, removed: false },
    global: createGlobalTestConfig({ stubs: { VmActions: true } }),
  })
}

const vmBeingDeleted = createVm({ current_operations: { 'OpaqueRef:1': VM_OPERATIONS.DESTROY } })

it('disables its actions while the VM is being deleted', () => {
  const wrapper = mountVmTreeItem(vmBeingDeleted)

  expect(wrapper.getComponent(VtsActionsMenu).props('disabled')).toBe(true)
})

it('disables its actions while the VM is being deleted, even for a user without the privilege to delete it', () => {
  currentUserMock.logInUser()

  const wrapper = mountVmTreeItem(vmBeingDeleted)

  expect(wrapper.getComponent(VtsActionsMenu).props('disabled')).toBe(true)
})

it('keeps its actions enabled for a VM that is not being deleted', () => {
  const wrapper = mountVmTreeItem(createVm())

  expect(wrapper.getComponent(VtsActionsMenu).props('disabled')).toBe(false)
})
