import BackupJobFormDynamicSelection from '@/modules/backup-job/components/form/inputs/BackupJobFormDynamicSelection.vue'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { mount } from '@vue/test-utils'

it('emits blur when the user leaves the query', async () => {
  const wrapper = mount(BackupJobFormDynamicSelection, {
    props: { schema: {}, items: [], countLabel: '0 VMs', modelValue: '' },
    global: createGlobalTestConfig(),
  })

  await wrapper.get('input').trigger('focusout')

  expect(wrapper.emitted('blur')).toHaveLength(1)
})
