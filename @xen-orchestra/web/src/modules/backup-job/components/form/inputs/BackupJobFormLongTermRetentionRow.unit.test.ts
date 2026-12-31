import BackupJobFormLongTermRetentionRow from '@/modules/backup-job/components/form/inputs/BackupJobFormLongTermRetentionRow.vue'
import { createSelectBindings } from '@/test/create-select-bindings.ts'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { blurField } from '@core-test/field-events.ts'
import { mount } from '@vue/test-utils'

it('emits blur when the user leaves the retention', async () => {
  const wrapper = mount(BackupJobFormLongTermRetentionRow, {
    props: { period: 'daily', keepSelectId: createSelectBindings('Keep').id, modelValue: 1 },
    global: createGlobalTestConfig({ stubs: { VtsSelect: true } }),
  })

  expect(await blurField(wrapper, 'input')).toHaveLength(1)
})
