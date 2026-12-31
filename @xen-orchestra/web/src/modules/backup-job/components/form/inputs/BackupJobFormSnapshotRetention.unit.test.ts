import BackupJobFormSnapshotRetention from '@/modules/backup-job/components/form/inputs/BackupJobFormSnapshotRetention.vue'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { blurField } from '@core-test/field-events.ts'
import { mount } from '@vue/test-utils'

it('emits blur when the user leaves the retention', async () => {
  const wrapper = mount(BackupJobFormSnapshotRetention, {
    props: { label: 'Snapshots to retain', modelValue: 1 },
    global: createGlobalTestConfig(),
  })

  expect(await blurField(wrapper, 'input')).toHaveLength(1)
})
