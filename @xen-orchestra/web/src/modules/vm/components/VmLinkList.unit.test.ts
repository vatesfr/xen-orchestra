import VmLinkList from '@/modules/vm/components/VmLinkList.vue'
import type { FrontXoVm } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import { createVm } from '@/test/create-vm.ts'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import UiLink from '@core/components/ui/link/UiLink.vue'
import { objectIcon } from '@core/icons'
import { findLinks } from '@core-test/find-links.ts'
import { VM_OPERATIONS, VM_POWER_STATE } from '@vates/types'
import { mount } from '@vue/test-utils'

function mountLinkList(vms: FrontXoVm[]) {
  return mount(VmLinkList, {
    props: { vms },
    global: createGlobalTestConfig(),
  })
}

const vms = [
  createVm({ id: 'vm-1' as FrontXoVm['id'], name_label: 'Web server', power_state: VM_POWER_STATE.RUNNING }),
  createVm({ id: 'vm-2' as FrontXoVm['id'], name_label: 'Database', power_state: VM_POWER_STATE.HALTED }),
]

it('links the name of every VM to its dashboard, in order', () => {
  expect(findLinks(mountLinkList(vms))).toEqual([
    ['Web server', '/vm/vm-1/dashboard'],
    ['Database', '/vm/vm-2/dashboard'],
  ])
})

it('shows the icon matching the power state of every VM', () => {
  const wrapper = mountLinkList(vms)

  expect(wrapper.findAllComponents(UiLink).map(link => link.props('icon'))).toEqual([
    objectIcon('vm', 'running'),
    objectIcon('vm', 'halted'),
  ])
})

it('shows the busy icon while the power state of a VM is changing', () => {
  const wrapper = mountLinkList([
    createVm({ power_state: VM_POWER_STATE.HALTED, current_operations: { 'task-1': VM_OPERATIONS.START } }),
  ])

  expect(wrapper.getComponent(UiLink).props('icon')).toBe(objectIcon('vm', 'busy'))
})

it('renders no link when there is no VM', () => {
  expect(findLinks(mountLinkList([]))).toEqual([])
})
