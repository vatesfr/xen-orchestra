import VmBackupArchiveVdisCard from '@/modules/backup-archive/components/list/panel/cards/VmBackupArchiveVdisCard.vue'
import type { FrontXoVmBackupArchive } from '@/modules/backup-archive/remote-resources/use-xo-vm-backup-archive-collection.ts'
import { createVmBackupArchive } from '@/test/create-vm-backup-archive.ts'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { t } from '@/test/i18n.ts'
import UiPanelCardTitle from '@core/components/ui/panel-card-title/UiPanelCardTitle.vue'
import { mount } from '@vue/test-utils'

function mountCard(disks: FrontXoVmBackupArchive['disks']) {
  return mount(VmBackupArchiveVdisCard, {
    props: { backupArchive: createVmBackupArchive({ disks }) },
    global: createGlobalTestConfig(),
  })
}

const disk = (id: string, name: string) => ({ id, name, uuid: `${id}-uuid` }) as FrontXoVmBackupArchive['disks'][number]

it('counts the disks of the archive', () => {
  const wrapper = mountCard([disk('disk-1', 'System'), disk('disk-2', 'Data')])

  expect(wrapper.getComponent(UiPanelCardTitle).props('counter')).toBe(2)
})

it('lists every disk by name, in order, with an unknown name for a disk without one', () => {
  const wrapper = mountCard([disk('disk-1', 'System'), disk('disk-2', '')])

  expect(wrapper.findAll('li').map(item => item.text())).toEqual(['System', t('unknown')])
})
