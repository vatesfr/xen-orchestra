import NewBackupJobDrawer from '@/modules/backup-job/components/drawer/NewBackupJobDrawer.vue'
import BackupJobPlanningStep from '@/modules/backup-job/components/form/steps/BackupJobPlanningStep.vue'
import BackupJobReviewStep from '@/modules/backup-job/components/form/steps/BackupJobReviewStep.vue'
import BackupJobSourceStep from '@/modules/backup-job/components/form/steps/BackupJobSourceStep.vue'
import BackupJobTargetStep from '@/modules/backup-job/components/form/steps/BackupJobTargetStep.vue'
import BackupJobTransferStep from '@/modules/backup-job/components/form/steps/BackupJobTransferStep.vue'
import { mockBackupJobFormCollections, resetBackupJobFormCollections } from '@/test/backup-job-form-collections.ts'
import { t } from '@/test/i18n.ts'
import { mountSettled } from '@/test/mount-with-props.ts'
import { itCancelsFromCancelButton, itGoesBackToStep, itShowsStep } from '@core-test/drawer.ts'
import { fillField } from '@core-test/find-input-labels.ts'
import { findShownComponentNames } from '@core-test/find-shown-components.ts'
import { submitForm } from '@core-test/submit-form.ts'
import { flushPromises, type VueWrapper } from '@vue/test-utils'

mockBackupJobFormCollections()

beforeEach(() => {
  resetBackupJobFormCollections()
})

const STEPS = {
  source: BackupJobSourceStep,
  transfer: BackupJobTransferStep,
  target: BackupJobTargetStep,
  planning: BackupJobPlanningStep,
  review: BackupJobReviewStep,
}

function mountDrawer() {
  return mountSettled(NewBackupJobDrawer, {}, { attachTo: document.body })
}

function findRenderedSteps(wrapper: VueWrapper) {
  return findShownComponentNames(wrapper, STEPS)
}

async function selectRadio(wrapper: VueWrapper, label: string) {
  const radio = wrapper.findAll('.ui-radio-button').find(radio => radio.text() === label)

  if (radio === undefined) {
    throw new Error(`No radio "${label}"`)
  }

  await radio.get('input').setValue()
  await flushPromises()
}

async function mountDrawerAtTransferStep() {
  const wrapper = await mountDrawer()
  await fillField(wrapper, t('name'), 'Daily backup')
  await submitForm(wrapper)

  return wrapper
}

async function mountMetadataDrawerAtTargetStep() {
  const wrapper = await mountDrawer()
  await fillField(wrapper, t('name'), 'Metadata backup')
  await selectRadio(wrapper, t('pool-metadata-and-xo-config'))
  await submitForm(wrapper)

  return wrapper
}

async function mountMetadataDrawerAtReviewStep() {
  const wrapper = await mountMetadataDrawerAtTargetStep()
  await fillField(wrapper, t('minimum-backups-to-retain'), '3')
  await submitForm(wrapper)
  await submitForm(wrapper)

  return wrapper
}

describe('source step', () => {
  itShowsStep('is the first step, offering to cancel or to continue', mountDrawer, findRenderedSteps, {
    step: ['source'],
    buttons: [t('cancel'), t('action:continue')],
  })

  it('stays on the step when it is submitted while invalid', async () => {
    const wrapper = await mountDrawer()

    await submitForm(wrapper)

    expect(findRenderedSteps(wrapper)).toEqual(['source'])
  })

  itCancelsFromCancelButton(mountDrawer)
})

describe('transfer step', () => {
  itShowsStep(
    'follows a valid source step, offering to go back or to continue',
    mountDrawerAtTransferStep,
    findRenderedSteps,
    { step: ['transfer'], buttons: [t('action:back'), t('action:continue')] }
  )

  itGoesBackToStep('goes back to the source step, without cancelling', mountDrawerAtTransferStep, findRenderedSteps, [
    'source',
  ])
})

describe('metadata backup', () => {
  it('goes from the source step to the target step', async () => {
    const wrapper = await mountMetadataDrawerAtTargetStep()

    expect(findRenderedSteps(wrapper)).toEqual(['target'])
  })

  itShowsStep('reaches the review, offering to create the job', mountMetadataDrawerAtReviewStep, findRenderedSteps, {
    step: ['review'],
    buttons: [t('action:back'), t('action:create')],
  })

  it('confirms the payload of the job once the review is submitted', async () => {
    const wrapper = await mountMetadataDrawerAtReviewStep()

    await submitForm(wrapper)

    expect(wrapper.emitted('confirm')).toEqual([
      [expect.objectContaining({ type: 'metadataBackup', name: 'Metadata backup' })],
    ])
  })

  it('goes back to the edited step from the review', async () => {
    const wrapper = await mountMetadataDrawerAtReviewStep()

    await wrapper.getComponent(BackupJobReviewStep).vm.$emit('edit', 'target')
    await flushPromises()

    expect(findRenderedSteps(wrapper)).toEqual(['target'])
  })
})
