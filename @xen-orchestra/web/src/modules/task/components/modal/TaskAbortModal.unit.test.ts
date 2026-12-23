import TaskAbortModal from '@/modules/task/components/modal/TaskAbortModal.vue'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { t } from '@/test/i18n.ts'
import VtsOverlayCancelButton from '@core/components/overlay/VtsOverlayCancelButton.vue'
import VtsOverlayConfirmButton from '@core/components/overlay/VtsOverlayConfirmButton.vue'
import { mount } from '@vue/test-utils'

function mountModal(skipCleanup: boolean, { isBackupRun = true, name = 'Nightly' } = {}) {
  return mount(TaskAbortModal, { props: { skipCleanup, isBackupRun, name }, global: createGlobalTestConfig() })
}

it('asks to confirm the abort of the named job, whose cleanup still runs', () => {
  const wrapper = mountModal(false)

  expect(wrapper.text()).toContain(t('modal:confirm-task-abort?', { job: 'Nightly' }))
  expect(wrapper.text()).toContain(t('modal:task-abort-message'))
  expect(wrapper.getComponent(VtsOverlayConfirmButton).text()).toBe(t('action:abort'))
})

it('asks to confirm the abort of a named task that is not a backup run, without a word on a cleanup', () => {
  const wrapper = mountModal(false, { isBackupRun: false, name: 'Schedule sequence' })

  expect(wrapper.text()).toContain(t('modal:confirm-task-abort?', { job: 'Schedule sequence' }))
  expect(wrapper.text()).toContain(t('modal:task-abort-message:task'))
  expect(wrapper.text()).not.toContain(t('modal:task-abort-message'))
  expect(wrapper.getComponent(VtsOverlayConfirmButton).text()).toBe(t('action:abort'))
})

it('warns about what a stopped cleanup of the named job leaves before confirming', () => {
  const wrapper = mountModal(true)

  expect(wrapper.text()).toContain(t('modal:confirm-task-stop-cleanup?', { job: 'Nightly' }))
  expect(wrapper.text()).toContain(t('modal:task-stop-cleanup-message'))
  expect(wrapper.getComponent(VtsOverlayConfirmButton).text()).toBe(t('action:stop-cleanup-now'))
})

it('confirms', async () => {
  const wrapper = mountModal(true)

  await wrapper.get('form').trigger('submit')

  expect(wrapper.emitted('confirm')).toHaveLength(1)
  expect(wrapper.emitted('cancel')).toBeUndefined()
})

it('cancels', async () => {
  const wrapper = mountModal(false)

  await wrapper.getComponent(VtsOverlayCancelButton).trigger('click')

  expect(wrapper.emitted('cancel')).toHaveLength(1)
  expect(wrapper.emitted('confirm')).toBeUndefined()
})
