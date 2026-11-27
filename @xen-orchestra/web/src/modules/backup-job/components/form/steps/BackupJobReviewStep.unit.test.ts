import BackupJobReviewSection from '@/modules/backup-job/components/form/review/BackupJobReviewSection.vue'
import BackupJobReviewStep from '@/modules/backup-job/components/form/steps/BackupJobReviewStep.vue'
import { useNewBackupJobForm } from '@/modules/backup-job/form/new/use-new-backup-job-form.ts'
import { mockBackupJobFormCollections, resetBackupJobFormCollections } from '@/test/backup-job-form-collections.ts'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { t } from '@/test/i18n.ts'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { defineComponent, h } from 'vue'

mockBackupJobFormCollections()

beforeEach(() => {
  resetBackupJobFormCollections()
})

async function mountReviewStep({ isMetadata = false } = {}) {
  const wrapper = mount(
    defineComponent({
      emits: ['edit'],
      setup(_, { emit }) {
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
            onEdit: (step: string) => emit('edit', step),
          })
      },
    }),
    { global: createGlobalTestConfig() }
  )

  await flushPromises()

  return wrapper
}

function findSectionTitles(wrapper: VueWrapper) {
  return wrapper.findAllComponents(BackupJobReviewSection).map(section => section.props('title'))
}

it('reviews the source, the transfer, the target and the planning', async () => {
  const wrapper = await mountReviewStep()

  expect(findSectionTitles(wrapper)).toEqual([t('source'), t('transfer'), t('target'), t('planning')])
})

it('reviews no transfer for a metadata backup', async () => {
  const wrapper = await mountReviewStep({ isMetadata: true })

  expect(findSectionTitles(wrapper)).toEqual([t('source'), t('target'), t('planning')])
})

it.each(['source', 'transfer', 'target', 'planning'])('goes back to the %s step to edit it', async step => {
  const wrapper = await mountReviewStep()

  const section = wrapper.findAllComponents(BackupJobReviewSection).find(section => section.props('title') === t(step))

  await section!.get('button').trigger('click')

  expect(wrapper.emitted('edit')).toEqual([[step]])
})
