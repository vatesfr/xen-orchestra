import { useEditBackupJobForm } from '@/modules/backup-job/form/edit/use-edit-backup-job-form.ts'
import type { FrontXoMetadataBackupJob } from '@/modules/backup-job/remote-resources/use-xo-backup-job-collection.ts'
import { createMetadataBackupJob } from '@/test/create-backup-job.ts'
import { createSchedule } from '@/test/create-schedule.ts'
import { backupJobFormCollectionsMock, mockBackupJobFormCollections } from '@/test/mock-backup-job-form-collections.ts'
import { mountComposableWithI18n } from '@/test/mount-composable.ts'
import { flushPromises } from '@vue/test-utils'

mockBackupJobFormCollections()

beforeEach(() => {
  backupJobFormCollectionsMock.reset()
})

const SCHEDULE = createSchedule({ id: 'schedule-1' as ReturnType<typeof createSchedule>['id'] })

function createJob(withRetention: boolean): FrontXoMetadataBackupJob {
  return createMetadataBackupJob({
    name: 'Metadata job',
    settings: { '': {}, [SCHEDULE.id]: { retentionXoMetadata: withRetention ? 3 : undefined } },
  })
}

async function mountEditForm({ withRetention = true }: { withRetention?: boolean } = {}) {
  const form = mountComposableWithI18n(() => useEditBackupJobForm(createJob(withRetention), SCHEDULE))

  await flushPromises()

  return form
}

describe('form data', () => {
  it('starts from the backup job', async () => {
    const form = await mountEditForm()

    expect(form.source.formData).toMatchObject({ name: 'Metadata job', dataSource: 'metadata' })
    expect(form.target.backupRepository.formData.exportRetention).toBe(3)
  })

  it('does not let the data dependant fields be edited', async () => {
    const form = await mountEditForm()

    expect(form.source.bindings.dataSource.disabled).toBe(true)
    expect(form.source.bindings.mode.disabled).toBe(true)
  })
})

describe('savedFormDataSet', () => {
  it('keeps the data of the backup job', async () => {
    const form = await mountEditForm()

    expect(form.savedFormDataSet?.source.name).toBe('Metadata job')
    expect(form.savedFormDataSet?.target.backupRepository.exportRetention).toBe(3)
  })

  it('does not follow the edition', async () => {
    const form = await mountEditForm()

    form.source.formData.name = 'Renamed job'
    form.target.backupRepository.formData.exportRetention = 10

    expect(form.savedFormDataSet?.source.name).toBe('Metadata job')
    expect(form.savedFormDataSet?.target.backupRepository.exportRetention).toBe(3)
  })
})

describe('validateAndBuildPayload', () => {
  it('builds the payload of a valid job, the schedule being keyed by its id', async () => {
    const form = await mountEditForm()

    const payload = await form.validateAndBuildPayload()

    expect(payload).toMatchObject({ type: 'metadataBackup', name: 'Metadata job' })
    expect(Object.keys(payload!.schedules)).toEqual([SCHEDULE.id])
    expect(payload!.settings[SCHEDULE.id]).toMatchObject({ retentionXoMetadata: 3 })
  })

  it('builds the payload of the edited data', async () => {
    const form = await mountEditForm()
    form.source.formData.name = 'Renamed job'

    expect(await form.validateAndBuildPayload()).toMatchObject({ name: 'Renamed job' })
  })

  it('builds no payload while a step is invalid', async () => {
    const form = await mountEditForm({ withRetention: false })

    expect(await form.validateAndBuildPayload()).toBeUndefined()
  })

  it('removes the pools of the job with an empty pattern', async () => {
    const form = await mountEditForm()
    form.source.formData.saveXoConfig = true
    form.source.formData.savePoolsMetadata = false
    await flushPromises()

    expect(await form.validateAndBuildPayload()).toMatchObject({ pools: { id: { __or: [] } } })
  })
})
