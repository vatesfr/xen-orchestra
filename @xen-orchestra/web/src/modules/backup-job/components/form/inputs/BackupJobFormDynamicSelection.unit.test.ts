import BackupJobFormDynamicSelection from '@/modules/backup-job/components/form/inputs/BackupJobFormDynamicSelection.vue'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { mount } from '@vue/test-utils'

function mountDynamicSelection() {
  return mount(BackupJobFormDynamicSelection, {
    props: { schema: {}, items: [], countLabel: '0 VMs', modelValue: '' },
    global: createGlobalTestConfig(),
  })
}

it('emits blur when the user leaves the query', async () => {
  const wrapper = mountDynamicSelection()

  await wrapper.get('input').trigger('focusout')

  expect(wrapper.emitted('blur')).toHaveLength(1)
})

it('emits no blur when the user goes from the query to its buttons', async () => {
  const wrapper = mountDynamicSelection()

  await wrapper.get('input').trigger('focusout', { relatedTarget: wrapper.get('button').element })

  expect(wrapper.emitted('blur')).toBeUndefined()
})
