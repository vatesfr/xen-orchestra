import BackupLogBackedUpVmsCard from '@/modules/backup-log/components/list/panel/cards/BackupLogBackedUpVmsCard.vue'
import type { FrontXoBackupLog } from '@/modules/backup-log/remote-resources/use-xo-backup-log-collection.ts'
import type { FrontXoVm } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import { createBackupLog, createBackupLogTask, createBackupLogVmTask } from '@/test/create-backup-log.ts'
import { createVm } from '@/test/create-vm.ts'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { t } from '@/test/i18n.ts'
import { vmCollectionMock, mockXoVmCollection } from '@/test/mock-xo-vm-collection.ts'
import UiPanelCardTitle from '@core/components/ui/panel-card-title/UiPanelCardTitle.vue'
import { objectIcon } from '@core/icons'
import { findLinks } from '@core-test/find-links.ts'
import { mount } from '@vue/test-utils'

mockXoVmCollection()

beforeEach(() => {
  vmCollectionMock.reset()
})

function mountCard(backupLog: FrontXoBackupLog) {
  return mount(BackupLogBackedUpVmsCard, {
    props: { backupLog },
    global: createGlobalTestConfig(),
  })
}

function findItems(wrapper: ReturnType<typeof mountCard>) {
  return wrapper.findAll('li').map(item => item.text())
}

it('titles the card with the count of backed up VMs', () => {
  const wrapper = mountCard(createBackupLog({ tasks: [createBackupLogVmTask('vm-1'), createBackupLogVmTask('vm-2')] }))

  expect(wrapper.getComponent(UiPanelCardTitle).props('label')).toBe(t('backed-up-vms'))
  expect(wrapper.getComponent(UiPanelCardTitle).props('counter')).toBe(2)
})

it('lists the VMs, linked to their dashboard with the icon of their power state', () => {
  vmCollectionMock.vms.value = [createVm({ id: 'vm-1' as FrontXoVm['id'], name_label: 'Alpha VM' })]

  const wrapper = mountCard(createBackupLog({ tasks: [createBackupLogVmTask('vm-1')] }))

  expect(findLinks(wrapper.get('li'))).toEqual([['Alpha VM', '/vm/vm-1/dashboard']])
  expect(wrapper.getComponent({ name: 'UiLink' }).props('icon')).toBe(objectIcon('vm', 'running'))
})

it('shows a VM that no longer exists by the name kept in the log, without link', () => {
  const vmTask = createBackupLogTask({ message: 'backup VM', data: { type: 'VM', id: 'vm-1', name_label: 'Old VM' } })

  const wrapper = mountCard(createBackupLog({ tasks: [vmTask] }))

  expect(findItems(wrapper)).toEqual(['Old VM'])
  expect(wrapper.find('li a').exists()).toBe(false)
})

it('shows a VM that no longer exists and has no name in the log by its id', () => {
  const wrapper = mountCard(createBackupLog({ tasks: [createBackupLogVmTask('vm-1')] }))

  expect(findItems(wrapper)).toEqual(['vm-1'])
})

it('only lists the VM tasks', () => {
  const wrapper = mountCard(
    createBackupLog({
      tasks: [
        createBackupLogVmTask('vm-1'),
        createBackupLogTask({ message: 'remote', data: { type: 'remote', id: 'br-1' } }),
      ],
    })
  )

  expect(findItems(wrapper)).toEqual(['vm-1'])
})

it('lists nothing for a log without VM', () => {
  const wrapper = mountCard(createBackupLog({ tasks: [] }))

  expect(wrapper.getComponent(UiPanelCardTitle).props('counter')).toBe(0)
  expect(wrapper.find('li').exists()).toBe(false)
})
