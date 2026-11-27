import NewBackupJobDrawer from '@/modules/backup-job/components/drawer/NewBackupJobDrawer.vue'
import BackupJobPlanningStep from '@/modules/backup-job/components/form/steps/BackupJobPlanningStep.vue'
import BackupJobReviewStep from '@/modules/backup-job/components/form/steps/BackupJobReviewStep.vue'
import BackupJobSourceStep from '@/modules/backup-job/components/form/steps/BackupJobSourceStep.vue'
import BackupJobTargetStep from '@/modules/backup-job/components/form/steps/BackupJobTargetStep.vue'
import BackupJobTransferStep from '@/modules/backup-job/components/form/steps/BackupJobTransferStep.vue'
import { mockBackupJobFormCollections, resetBackupJobFormCollections } from '@/test/backup-job-form-collections.ts'
import { cancelDrawer, findDrawerButtonLabels, submitDrawer } from '@/test/drawer.ts'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { t } from '@/test/i18n.ts'
import { getButton } from '@core-test/get-button.ts'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'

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

async function mountDrawer() {
  const wrapper = mount(NewBackupJobDrawer, { global: createGlobalTestConfig(), attachTo: document.body })
  await flushPromises()

  return wrapper
}

function findRenderedSteps(wrapper: VueWrapper) {
  return (Object.keys(STEPS) as (keyof typeof STEPS)[]).filter(step => wrapper.findComponent(STEPS[step]).exists())
}

function getField(wrapper: VueWrapper, label: string) {
  const field = wrapper.findAll('.vts-input-wrapper').find(field => field.get('.ui-label').text().includes(label))

  if (field === undefined) {
    throw new Error(`No field labelled "${label}"`)
  }

  return field
}

async function fill(wrapper: VueWrapper, label: string, value: string) {
  await getField(wrapper, label).get('input').setValue(value)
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
  await fill(wrapper, t('name'), 'Daily backup')
  await submitDrawer(wrapper)

  return wrapper
}

async function mountMetadataDrawerAtTargetStep() {
  const wrapper = await mountDrawer()
  await fill(wrapper, t('name'), 'Metadata backup')
  await selectRadio(wrapper, t('pool-metadata-and-xo-config'))
  await submitDrawer(wrapper)

  return wrapper
}

async function mountMetadataDrawerAtReviewStep() {
  const wrapper = await mountMetadataDrawerAtTargetStep()
  await fill(wrapper, t('minimum-backups-to-retain'), '3')
  await submitDrawer(wrapper)
  await submitDrawer(wrapper)

  return wrapper
}

describe('source step', () => {
  it('is the first step, offering to cancel or to continue', async () => {
    const wrapper = await mountDrawer()

    expect(findRenderedSteps(wrapper)).toEqual(['source'])
    expect(findDrawerButtonLabels(wrapper)).toEqual([t('cancel'), t('action:continue')])
  })

  it('stays on the step when it is submitted while invalid', async () => {
    const wrapper = await mountDrawer()

    await submitDrawer(wrapper)

    expect(findRenderedSteps(wrapper)).toEqual(['source'])
  })

  it('cancels from the cancel button', async () => {
    const wrapper = await mountDrawer()

    await cancelDrawer(wrapper)

    expect(wrapper.emitted('cancel')).toHaveLength(1)
  })
})

describe('transfer step', () => {
  it('follows a valid source step, offering to go back or to continue', async () => {
    const wrapper = await mountDrawerAtTransferStep()

    expect(findRenderedSteps(wrapper)).toEqual(['transfer'])
    expect(findDrawerButtonLabels(wrapper)).toEqual([t('action:back'), t('action:continue')])
  })

  it('goes back to the source step, without cancelling', async () => {
    const wrapper = await mountDrawerAtTransferStep()

    await getButton(wrapper, t('action:back')).trigger('click')
    await flushPromises()

    expect(findRenderedSteps(wrapper)).toEqual(['source'])
    expect(wrapper.emitted('cancel')).toBeUndefined()
  })
})

describe('metadata backup', () => {
  it('goes from the source step to the target step', async () => {
    const wrapper = await mountMetadataDrawerAtTargetStep()

    expect(findRenderedSteps(wrapper)).toEqual(['target'])
  })

  it('reaches the review, offering to create the job', async () => {
    const wrapper = await mountMetadataDrawerAtReviewStep()

    expect(findRenderedSteps(wrapper)).toEqual(['review'])
    expect(findDrawerButtonLabels(wrapper)).toEqual([t('action:back'), t('action:create')])
  })

  it('confirms the payload of the job once the review is submitted', async () => {
    const wrapper = await mountMetadataDrawerAtReviewStep()

    await submitDrawer(wrapper)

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
