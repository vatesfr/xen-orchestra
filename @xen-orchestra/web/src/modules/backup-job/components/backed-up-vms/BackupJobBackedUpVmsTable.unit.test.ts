import BackupJobBackedUpVmsTable from '@/modules/backup-job/components/backed-up-vms/BackupJobBackedUpVmsTable.vue'
import type { FrontXoVmBackupJob } from '@/modules/backup-job/remote-resources/use-xo-backup-job-collection.ts'
import type { FrontXoVdi } from '@/modules/vdi/remote-resources/use-xo-vdi-collection.ts'
import type { FrontXoVm } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import { createVmBackupJob } from '@/test/create-backup-job.ts'
import { createVm } from '@/test/create-vm.ts'
import { findStateHeroTypes } from '@/test/find-state-hero-types.ts'
import { findTableColumn, findTableColumnCells } from '@/test/find-table-cells.ts'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { t } from '@/test/i18n.ts'
import { xoCollectionsMock, mockXoCollections } from '@/test/mock-xo-collections.ts'
import { vmCollectionMock, mockXoVmCollection } from '@/test/mock-xo-vm-collection.ts'
import { vmDeviceCollectionsMock, mockXoVmDeviceCollections } from '@/test/mock-xo-vm-device-collections.ts'
import { seedVmDisks } from '@/test/seed-vm-disks.ts'
import UiLink from '@core/components/ui/link/UiLink.vue'
import { objectIcon } from '@core/icons'
import { formatSizeRaw } from '@core/utils/size.util.ts'
import { mount } from '@vue/test-utils'

mockXoCollections('pool')

mockXoVmCollection()

mockXoVmDeviceCollections('vbd', 'vdi')

beforeEach(() => {
  vmCollectionMock.reset()
  xoCollectionsMock.reset()
  vmDeviceCollectionsMock.reset()
})

function mountTable(
  vms: FrontXoVmBackupJob['vms'] = { id: { __or: ['vm-1' as FrontXoVm['id'], 'vm-2' as FrontXoVm['id']] } },
  { busy = false, error = false } = {}
) {
  return mount(BackupJobBackedUpVmsTable, {
    props: { backupJob: createVmBackupJob({ vms }), busy, error },
    global: createGlobalTestConfig(),
  })
}

it('tells when the backup job has no VM', () => {
  expect(mountTable({ id: { __or: [] } }).text()).toContain(t('no-vm-detected'))
})

it('lists the VMs of the backup job, linked to their dashboard with the icon of their power state', () => {
  vmCollectionMock.vms.value = [
    createVm({ id: 'vm-1' as FrontXoVm['id'], name_label: 'Alpha VM' }),
    createVm({ id: 'vm-2' as FrontXoVm['id'], name_label: 'Beta VM' }),
    createVm({ id: 'vm-3' as FrontXoVm['id'], name_label: 'Not backed up VM' }),
  ]

  const links = findTableColumnCells(mountTable(), t('vm')).map(cell => cell.getComponent(UiLink))

  expect(links.map(link => [link.text(), link.attributes('href')])).toEqual([
    ['Alpha VM', '/vm/vm-1/dashboard'],
    ['Beta VM', '/vm/vm-2/dashboard'],
  ])
  expect(links[0].props('icon')).toBe(objectIcon('vm', 'running'))
})

it('lists the VMs matching the smart mode, except the ones tagged xo:no-bak', () => {
  vmCollectionMock.vms.value = [
    createVm({ id: 'vm-1' as FrontXoVm['id'], name_label: 'Alpha VM', tags: ['test'] }),
    createVm({ id: 'vm-2' as FrontXoVm['id'], name_label: 'Beta VM', tags: ['other'] }),
    createVm({ id: 'vm-3' as FrontXoVm['id'], name_label: 'Gamma VM', tags: ['test', 'xo:no-bak'] }),
  ]

  const wrapper = mountTable({ type: 'VM', tags: { __or: [['test']] } })

  expect(findTableColumn(wrapper, t('vm'))).toEqual(['Alpha VM'])
})

it('sums the size of the disks of the VM, ignoring the CD drives', () => {
  vmCollectionMock.vms.value = [
    createVm({
      id: 'vm-1' as FrontXoVm['id'],
      $VBDs: seedVmDisks([
        { vdi: { id: 'vdi-1' as FrontXoVdi['id'], size: 1_073_741_824 } },
        { vdi: { id: 'vdi-2' as FrontXoVdi['id'], size: 1_073_741_824 } },
        { vbd: { is_cd_drive: true }, vdi: { id: 'vdi-3' as FrontXoVdi['id'], size: 5_368_709_120 } },
      ]),
    }),
  ]

  const { value, prefix } = formatSizeRaw(2_147_483_648, 2)
  const cellText = findTableColumnCells(mountTable(), t('virtual-size'))[0].text()

  expect(cellText).toContain(String(value))
  expect(cellText).toContain(prefix)
})

it('shows only the busy state while loading', () => {
  expect(findStateHeroTypes(mountTable(undefined, { busy: true }))).toEqual(['busy'])
})

it('shows only the error state when the VMs could not be loaded', () => {
  expect(findStateHeroTypes(mountTable(undefined, { error: true }))).toEqual(['error'])
})

describe('sort', () => {
  it('lists the VMs by name', () => {
    vmCollectionMock.vms.value = [
      createVm({ id: 'vm-1' as FrontXoVm['id'], name_label: 'Zulu VM' }),
      createVm({ id: 'vm-2' as FrontXoVm['id'], name_label: 'Alpha VM' }),
    ]

    expect(findTableColumn(mountTable(), t('vm'))).toEqual(['Alpha VM', 'Zulu VM'])
  })
})
