import BackupJobReviewSection from '@/modules/backup-job/components/form/review/BackupJobReviewSection.vue'
import BackupJobReviewStep from '@/modules/backup-job/components/form/steps/BackupJobReviewStep.vue'
import { useNewBackupJobForm } from '@/modules/backup-job/form/new/use-new-backup-job-form.ts'
import { mockBackupJobFormCollections } from '@/test/backup-job-form-collections.ts'
import { t } from '@/test/i18n.ts'
import { mountWithSetup } from '@/test/mount-with-setup.ts'
import { flushPromises, type VueWrapper } from '@vue/test-utils'
import { h } from 'vue'

mockBackupJobFormCollections()

async function mountReviewStep({ isMetadata = false } = {}) {
  const onEdit = vi.fn()

  const wrapper = mountWithSetup(() => {
    const { source, transfer, target, planning } = useNewBackupJobForm()

    if (isMetadata) {
      source.formData.dataSource = 'metadata'
    }

    return () =>
      h(BackupJobReviewStep, {
        source,
        transfer: source.isMetadata.value ? undefined : transfer,
        target,
        planning,
        onEdit,
      })
  })

  await flushPromises()

  return { wrapper, onEdit }
}

function findSectionTitles(wrapper: VueWrapper) {
  return wrapper.findAllComponents(BackupJobReviewSection).map(section => section.props('title'))
}

it('reviews the source, the transfer, the target and the planning', async () => {
  const { wrapper } = await mountReviewStep()

  expect(findSectionTitles(wrapper)).toEqual([t('source'), t('transfer'), t('target'), t('planning')])
})

it('reviews no transfer for a metadata backup', async () => {
  const { wrapper } = await mountReviewStep({ isMetadata: true })

  expect(findSectionTitles(wrapper)).toEqual([t('source'), t('target'), t('planning')])
})

it.each(['source', 'transfer', 'target', 'planning'])('goes back to the %s step to edit it', async step => {
  const { wrapper, onEdit } = await mountReviewStep()

  const section = wrapper.findAllComponents(BackupJobReviewSection).find(section => section.props('title') === t(step))

  await section!.get('button').trigger('click')

  expect(onEdit.mock.calls).toEqual([[step]])
})
