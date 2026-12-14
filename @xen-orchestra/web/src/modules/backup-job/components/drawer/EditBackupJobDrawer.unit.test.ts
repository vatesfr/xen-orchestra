import EditBackupJobDrawer from '@/modules/backup-job/components/drawer/EditBackupJobDrawer.vue'
import BackupJobPlanningStep from '@/modules/backup-job/components/form/steps/BackupJobPlanningStep.vue'
import BackupJobReviewStep from '@/modules/backup-job/components/form/steps/BackupJobReviewStep.vue'
import BackupJobSourceStep from '@/modules/backup-job/components/form/steps/BackupJobSourceStep.vue'
import BackupJobTargetStep from '@/modules/backup-job/components/form/steps/BackupJobTargetStep.vue'
import BackupJobTransferStep from '@/modules/backup-job/components/form/steps/BackupJobTransferStep.vue'
import type { FrontXoSchedule } from '@/modules/schedule/remote-resources/use-xo-schedule-collection.ts'
import { createMetadataBackupJob } from '@/test/create-backup-job.ts'
import { createSchedule } from '@/test/create-schedule.ts'
import { cancelDrawer, findDrawerButtonLabels, submitDrawer } from '@/test/drawer.ts'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { t } from '@/test/i18n.ts'
import { backupJobFormCollectionsMock, mockBackupJobFormCollections } from '@/test/mock-backup-job-form-collections.ts'
import { getButton } from '@core-test/get-button.ts'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'

mockBackupJobFormCollections()

beforeEach(() => {
  backupJobFormCollectionsMock.reset()
})

const SCHEDULE = createSchedule({ id: 'schedule-1' as FrontXoSchedule['id'] })

const STEPS = {
  source: BackupJobSourceStep,
  transfer: BackupJobTransferStep,
  target: BackupJobTargetStep,
  planning: BackupJobPlanningStep,
  review: BackupJobReviewStep,
}

const VALID_JOB = createMetadataBackupJob({
  name: 'Metadata job',
  settings: { '': {}, [SCHEDULE.id]: { retentionXoMetadata: 3 } },
})

async function mountDrawer(backupJob = VALID_JOB) {
  const wrapper = mount(EditBackupJobDrawer, {
    props: { backupJob, schedule: SCHEDULE },
    global: createGlobalTestConfig({
      stubs: {
        BackupJobSourceStep: true,
        BackupJobTransferStep: true,
        BackupJobTargetStep: true,
        BackupJobPlanningStep: true,
        BackupJobReviewStep: true,
      },
    }),
    attachTo: document.body,
  })
  await flushPromises()

  return wrapper
}

async function mountDrawerAtReviewStep() {
  const wrapper = await mountDrawer()
  await submitDrawer(wrapper)
  await submitDrawer(wrapper)
  await submitDrawer(wrapper)

  return wrapper
}

function findRenderedSteps(wrapper: VueWrapper) {
  return (Object.keys(STEPS) as (keyof typeof STEPS)[]).filter(step => wrapper.findComponent(STEPS[step]).exists())
}

async function goBack(wrapper: VueWrapper) {
  await getButton(wrapper, t('action:back')).trigger('click')
  await flushPromises()
}

describe('source step', () => {
  it('is the first step, prefilled with the job, offering to cancel or to continue', async () => {
    const wrapper = await mountDrawer()

    expect(findRenderedSteps(wrapper)).toEqual(['source'])
    expect(wrapper.getComponent(BackupJobSourceStep).props('form').formData.name).toBe('Metadata job')
    expect(findDrawerButtonLabels(wrapper)).toEqual([t('cancel'), t('action:continue')])
  })

  it('cancels from the cancel button', async () => {
    const wrapper = await mountDrawer()

    await cancelDrawer(wrapper)

    expect(wrapper.emitted('cancel')).toHaveLength(1)
    expect(wrapper.emitted('confirm')).toBeUndefined()
  })

  it('stays on the step when it is submitted while invalid', async () => {
    const wrapper = await mountDrawer(createMetadataBackupJob({ name: '', settings: { '': {} } }))

    await submitDrawer(wrapper)

    expect(findRenderedSteps(wrapper)).toEqual(['source'])
  })
})

describe('metadata backup', () => {
  it('goes from the source step to the target step, offering to go back or to continue', async () => {
    const wrapper = await mountDrawer()

    await submitDrawer(wrapper)

    expect(findRenderedSteps(wrapper)).toEqual(['target'])
    expect(findDrawerButtonLabels(wrapper)).toEqual([t('action:back'), t('action:continue')])
  })

  it('goes back to the previous step, without cancelling', async () => {
    const wrapper = await mountDrawer()
    await submitDrawer(wrapper)

    await goBack(wrapper)

    expect(findRenderedSteps(wrapper)).toEqual(['source'])
    expect(wrapper.emitted('cancel')).toBeUndefined()
  })

  it('reaches the review, offering to save the job', async () => {
    const wrapper = await mountDrawerAtReviewStep()

    expect(findRenderedSteps(wrapper)).toEqual(['review'])
    expect(findDrawerButtonLabels(wrapper)).toEqual([t('action:back'), t('action:save')])
  })

  it('confirms the payload of the job once the review is submitted', async () => {
    const wrapper = await mountDrawerAtReviewStep()

    await submitDrawer(wrapper)

    expect(wrapper.emitted('confirm')).toEqual([
      [
        expect.objectContaining({
          type: 'metadataBackup',
          name: 'Metadata job',
          schedules: { [SCHEDULE.id]: expect.objectContaining({ cron: SCHEDULE.cron }) },
        }),
      ],
    ])
  })

  it('goes back to the edited step from the review', async () => {
    const wrapper = await mountDrawerAtReviewStep()

    wrapper.getComponent(BackupJobReviewStep).vm.$emit('edit', 'target')
    await flushPromises()

    expect(findRenderedSteps(wrapper)).toEqual(['target'])
  })

  it('keeps the changes in the confirmed payload', async () => {
    const wrapper = await mountDrawer()
    wrapper.getComponent(BackupJobSourceStep).props('form').formData.name = 'Renamed job'
    await submitDrawer(wrapper)
    await submitDrawer(wrapper)
    await submitDrawer(wrapper)

    await submitDrawer(wrapper)

    expect(wrapper.emitted('confirm')).toEqual([[expect.objectContaining({ name: 'Renamed job' })]])
  })
})
