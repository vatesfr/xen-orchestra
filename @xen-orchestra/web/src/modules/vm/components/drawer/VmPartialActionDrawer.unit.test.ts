import VmPartialActionDrawer from '@/modules/vm/components/drawer/VmPartialActionDrawer.vue'
import type { FrontXoVm } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import { createVm } from '@/test/create-vm.ts'
import { findTableColumn, findTableHeaders } from '@/test/find-table-cells.ts'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { t } from '@/test/i18n.ts'
import UiDrawer from '@core/components/ui/drawer/UiDrawer.vue'
import { mount } from '@vue/test-utils'

const webServer = createVm({ id: 'vm-1' as FrontXoVm['id'], name_label: 'Web server' })
const database = createVm({ id: 'vm-2' as FrontXoVm['id'], name_label: 'Database' })
const backupServer = createVm({ id: 'vm-3' as FrontXoVm['id'], name_label: 'Backup server' })

function mountDrawer(props: Partial<InstanceType<typeof VmPartialActionDrawer>['$props']> = {}) {
  return mount(VmPartialActionDrawer, {
    props: {
      title: 'Partial deletion',
      summary: ['1 VM is protected', 'Only 2 out of 3 selected VMs will be deleted'],
      actionableVms: [webServer, database],
      blockedVms: [backupServer],
      actionableLabel: 'Good to go',
      blockedLabel: 'Protected',
      confirmLabel: 'Delete 2 VMs',
      ...props,
    },
    global: createGlobalTestConfig(),
  })
}

async function openBlockedTab(wrapper: ReturnType<typeof mountDrawer>) {
  const blockedTab = wrapper.findAll('.ui-tab-item').find(tab => tab.text() === 'Protected')

  await blockedTab?.trigger('click')
}

it('titles the drawer', () => {
  expect(mountDrawer().getComponent(UiDrawer).props('title')).toBe('Partial deletion')
})

it('shows each line of the summary', () => {
  const summary = mountDrawer()
    .findAll('.summary p')
    .map(paragraph => paragraph.text())

  expect(summary).toEqual(['1 VM is protected', 'Only 2 out of 3 selected VMs will be deleted'])
})

it('shows the info only when given one', () => {
  expect(mountDrawer().find('.summary + .info').exists()).toBe(false)
  expect(mountDrawer({ info: 'Update their configuration first' }).get('.summary + .info').text()).toBe(
    'Update their configuration first'
  )
})

it('lists the VMs to act on by default, without a reason', () => {
  const wrapper = mountDrawer({ getBlockedReason: () => 'Protected against deletion' })

  expect(findTableHeaders(wrapper)).toEqual([t('vm')])
  expect(findTableColumn(wrapper, t('vm'))).toEqual(['Web server', 'Database'])
})

it('lists the blocked VMs in their own tab', async () => {
  const wrapper = mountDrawer()

  await openBlockedTab(wrapper)

  expect(findTableHeaders(wrapper)).toEqual([t('vm')])
  expect(findTableColumn(wrapper, t('vm'))).toEqual(['Backup server'])
})

it('gives the reason of each blocked VM when it has one', async () => {
  const wrapper = mountDrawer({ getBlockedReason: vm => `${vm.name_label} is protected` })

  await openBlockedTab(wrapper)

  expect(findTableColumn(wrapper, t('vm'))).toEqual(['Backup server'])
  expect(findTableColumn(wrapper, t('reason'))).toEqual(['Backup server is protected'])
})

it('names the confirm button with its label', () => {
  expect(mountDrawer().get('button[type="submit"]').text()).toBe('Delete 2 VMs')
})

it('confirms the action when submitted', async () => {
  const wrapper = mountDrawer()

  await wrapper.get('form').trigger('submit')

  expect(wrapper.emitted('confirm')).toHaveLength(1)
})
