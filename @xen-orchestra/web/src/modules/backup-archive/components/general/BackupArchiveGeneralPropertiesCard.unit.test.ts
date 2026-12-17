import BackupArchiveGeneralPropertiesCard from '@/modules/backup-archive/components/general/BackupArchiveGeneralPropertiesCard.vue'
import { createVmBackupArchive } from '@/test/create-vm-backup-archive.ts'
import { findLabelledValues } from '@/test/find-rendered-values.ts'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { t } from '@/test/i18n.ts'
import { mount } from '@vue/test-utils'

it.each([
  [true, 'enabled'],
  [false, 'disabled'],
  [undefined, 'disabled'],
])('shows whether the archive is immutable (isImmutable: %s)', (isImmutable, label) => {
  const wrapper = mount(BackupArchiveGeneralPropertiesCard, {
    props: { backupArchive: createVmBackupArchive({ isImmutable }) },
    global: createGlobalTestConfig(),
  })

  expect(findLabelledValues(wrapper)).toEqual({ [t('immutable')]: t(label) })
})
