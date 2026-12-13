import { useBackupJobFormBase } from '@/modules/backup-job/form/use-backup-job-form-base.ts'
import { createBackupJobFormDataSet } from '@/modules/backup-job/utils/backup-job-form-default-data.util.ts'
import { backupJobFormCollectionsMock, mockBackupJobFormCollections } from '@/test/mock-backup-job-form-collections.ts'
import { mountComposableWithI18n } from '@/test/mount-composable.ts'
import { flushPromises } from '@vue/test-utils'

mockBackupJobFormCollections()

beforeEach(() => {
  backupJobFormCollectionsMock.reset()
})

function mountForm(options?: Parameters<typeof useBackupJobFormBase>[1]) {
  return mountComposableWithI18n(() => useBackupJobFormBase(createBackupJobFormDataSet(), options))
}

type Form = ReturnType<typeof mountForm>

async function selectMetadata(form: Form) {
  form.source.formData.dataSource = 'metadata'
  await flushPromises()
}

async function fillMetadataJob(form: Form) {
  await selectMetadata(form)
  form.source.formData.name = 'Metadata backup'
  form.target.backupRepository.formData.exportRetention = 3
}

describe('steps', () => {
  it('goes through the source, the transfer, the target, the planning and the review', () => {
    const form = mountForm()

    expect(form.steps).toEqual([
      { label: form.t('source') },
      { label: form.t('transfer') },
      { label: form.t('target') },
      { label: form.t('planning') },
      { label: form.t('review-and-confirm') },
    ])
  })

  it('has no transfer for a metadata backup', async () => {
    const form = mountForm()

    await selectMetadata(form)

    expect(form.steps.map(step => step.label)).not.toContain(form.t('transfer'))
    expect(form.steps).toHaveLength(4)
  })

  it('keeps the transfer of a mirror backup', async () => {
    const form = mountForm()

    form.source.formData.dataSource = 'mirror'
    await flushPromises()

    expect(form.steps.map(step => step.label)).toContain(form.t('transfer'))
  })
})

describe('navigation', () => {
  it('starts on the source', () => {
    const form = mountForm()

    expect(form.currentStep).toBe('source')
    expect(form.currentStepIndex).toBe(0)
  })

  it('stays on the current step while it is invalid', async () => {
    const form = mountForm()
    await selectMetadata(form)

    await form.next()

    expect(form.currentStep).toBe('source')
  })

  it('goes to the next step once the current one is valid', async () => {
    const form = mountForm()
    await fillMetadataJob(form)

    await form.next()

    expect(form.currentStep).toBe('target')
  })

  it('does not go past the review', async () => {
    const form = mountForm()
    form.goToStep('review')

    await form.next()

    expect(form.currentStep).toBe('review')
  })

  it('goes to the given step', () => {
    const form = mountForm()

    form.goToStep('planning')

    expect(form.currentStep).toBe('planning')
  })

  it('goes back to the previous step', () => {
    const form = mountForm()
    form.goToStep('target')

    form.back()

    expect(form.currentStep).toBe('transfer')
  })

  it('does not go back before the source', () => {
    const form = mountForm()

    form.back()

    expect(form.currentStep).toBe('source')
  })
})

describe('validateAndBuildPayload', () => {
  it('builds no payload while a step is invalid', async () => {
    const form = mountForm()
    await selectMetadata(form)
    form.source.formData.name = 'Metadata backup'

    expect(await form.validateAndBuildPayload()).toBeUndefined()
  })

  it('builds the payload of a valid job', async () => {
    const form = mountForm()
    await fillMetadataJob(form)

    expect(await form.validateAndBuildPayload()).toMatchObject({ type: 'metadataBackup', name: 'Metadata backup' })
  })

  it('does not validate the transfer of a metadata backup', async () => {
    const form = mountForm()
    await fillMetadataJob(form)
    form.transfer.formData.concurrency = undefined

    expect(await form.validateAndBuildPayload()).toBeDefined()
  })

  it('keys the schedule by default', async () => {
    const form = mountForm()
    await fillMetadataJob(form)

    const payload = await form.validateAndBuildPayload()

    expect(Object.keys(payload!.schedules)).toHaveLength(1)
    expect(Object.keys(payload!.schedules)).toEqual(Object.keys(payload!.settings).filter(key => key !== ''))
  })

  it('keys the schedule by the given schedule key', async () => {
    const form = mountForm({ scheduleKey: 'schedule-1' })
    await fillMetadataJob(form)

    const payload = await form.validateAndBuildPayload()

    expect(Object.keys(payload!.schedules)).toEqual(['schedule-1'])
    expect(payload!.settings['schedule-1']).toMatchObject({ retentionPoolMetadata: 3 })
  })
})

describe('isEditing', () => {
  it('lets the data source and the mode be chosen by default', () => {
    const form = mountForm()

    expect(form.source.bindings.dataSource.disabled).toBeFalsy()
    expect(form.source.bindings.mode.disabled).toBeFalsy()
  })

  it('disables the data source and the mode when editing', () => {
    const form = mountForm({ isEditing: true })

    expect(form.source.bindings.dataSource.disabled).toBe(true)
    expect(form.source.bindings.mode.disabled).toBe(true)
  })

  it('keeps no saved data by default', () => {
    expect(mountForm().savedFormDataSet).toBeUndefined()
  })

  it('keeps the saved data unchanged while the form is edited', async () => {
    const form = mountForm({ isEditing: true })

    expect(form.savedFormDataSet?.source.name).toBe('')

    form.source.formData.name = 'Daily backup'
    form.target.healthCheck.formData.healthCheckVmTags.push('prod')
    await flushPromises()

    expect(form.savedFormDataSet?.source.name).toBe('')
    expect(form.savedFormDataSet?.target.healthCheck.healthCheckVmTags).toEqual([])
  })
})
