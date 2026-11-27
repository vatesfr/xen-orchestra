import { useXoPluginConfigurationDelete } from '@/modules/plugin/composables/use-xo-plugin-configuration-delete.composable.ts'
import { useXoPluginDeleteConfigurationJob } from '@/modules/plugin/jobs/xo-plugin-delete-configuration.job.ts'
import { createJobStub } from '@/test/create-job-result.ts'
import { createPlugin, PLUGIN_CONFIGURATION } from '@/test/create-plugin.ts'
import { t } from '@/test/i18n.ts'
import { deleteModalMock, mockDeleteModal } from '@/test/mock-delete-modal.ts'
import { mountComposable } from '@/test/mount-composable.ts'

// The job deletes the configuration through the REST API
const deleteJob = createJobStub(useXoPluginDeleteConfigurationJob)

mockDeleteModal()

beforeEach(() => {
  deleteJob.reset()
  deleteModalMock.reset()
})

const plugin = createPlugin({
  loaded: false,
  configuration: PLUGIN_CONFIGURATION,
})

function mountDelete() {
  return mountComposable(() => useXoPluginConfigurationDelete(plugin)).wrapper.vm
}

it('asks to confirm the deletion of the configuration of the plugin', () => {
  mountDelete().deleteConfiguration()

  expect(deleteModalMock.open.mock.calls[0][0].props).toEqual({
    subject: t('plugin:configuration-of', { name: 'transport-email' }),
    description: t('plugin:delete-configuration-info'),
    confirmLabel: t('action:delete-configuration'),
  })
})

it('does not delete anything until confirmed', () => {
  mountDelete().deleteConfiguration()

  expect(deleteJob.run).not.toHaveBeenCalled()
})

it('deletes the configuration in the background once confirmed, so the modal closes right away', () => {
  mountDelete().deleteConfiguration()

  deleteModalMock.confirm()

  expect(deleteJob.run).toHaveBeenCalledWith({ detached: true })
})

it('exposes whether the configuration can be deleted, is being deleted, and why it cannot be', () => {
  deleteJob.setState({ canRun: false, isRunning: true, errorMessage: 'In progress' })

  const result = mountDelete()

  expect(result.canDeleteConfiguration).toBe(false)
  expect(result.isDeletingConfiguration).toBe(true)
  expect(result.deleteConfigurationErrorMessage).toBe('In progress')
})
