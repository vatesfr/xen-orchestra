import { type ImportVdiPayload, useXoVdiImportJob } from '@/modules/vdi/jobs/xo-vdi-import.job.ts'
import { hasRequested, hasUploaded } from '@/test/fetch-requests.ts'
import { itCannotRun, itCanRun } from '@/test/job-cases.ts'
import { expectJobRunning, mountConcurrentJobs } from '@/test/job-running.ts'
import { mountComposableWithI18n } from '@/test/mount-composable.ts'
import {
  DETACHED_IMPORT_VDI_PAYLOAD,
  getVdiAttachBody,
  getVdiBaseCannotRunCases,
  IMPORT_VDI_PAYLOAD,
  stubVdiCreated,
  stubVdiJobFailure,
  VDI_FORM_SR,
  VDI_FORM_VDI_ID,
} from '@/test/vdi-form-fixtures.ts'
import { createFile } from '@core-test/create-file.ts'
import { isUnloadPrevented } from '@core-test/is-unload-prevented.ts'
import { VBD_MODE } from '@vates/types'
import { nextTick } from 'vue'

const UPLOAD_ENDPOINT = `srs/${VDI_FORM_SR.id}/vdis?format=raw&name_label=VDI`

function mountImportJob(payload: ImportVdiPayload | undefined) {
  return mountComposableWithI18n(() => useXoVdiImportJob(payload))
}

describe('run', () => {
  it.each([
    ['without description', DETACHED_IMPORT_VDI_PAYLOAD, UPLOAD_ENDPOINT],
    [
      'with its description',
      { ...DETACHED_IMPORT_VDI_PAYLOAD, name_description: 'Imported' },
      `${UPLOAD_ENDPOINT}&name_description=Imported`,
    ],
  ])('uploads the file as a RAW VDI of the SR %s, and resolves its id', async (_, payload, endpoint) => {
    stubVdiCreated()

    await expect(mountImportJob(payload).run()).resolves.toBe(VDI_FORM_VDI_ID)
    expect(hasUploaded(endpoint, IMPORT_VDI_PAYLOAD.file)).toBe(true)
  })

  it('uploads a VHD file as a VHD VDI', async () => {
    stubVdiCreated()
    const payload: ImportVdiPayload = { ...DETACHED_IMPORT_VDI_PAYLOAD, format: 'vhd' }

    await mountImportJob(payload).run()

    expect(hasUploaded(`srs/${VDI_FORM_SR.id}/vdis?format=vhd&name_label=VDI`, payload.file)).toBe(true)
  })

  it('attaches the imported VDI to the VM read-write', async () => {
    stubVdiCreated()

    await mountImportJob(IMPORT_VDI_PAYLOAD).run()

    expect(hasRequested('POST', 'vbds', getVdiAttachBody(VBD_MODE.RW))).toBe(true)
  })

  it('attaches the imported VDI to no VM without one', async () => {
    stubVdiCreated()

    await mountImportJob(DETACHED_IMPORT_VDI_PAYLOAD).run()

    expect(hasRequested('POST', 'vbds')).toBe(false)
  })

  it.each([
    ['the upload error, without attaching the VDI', 'creation', false],
    ['the attach error once the VDI is imported', 'attachment', true],
  ] as const)('rejects with %s', async (_, failingRequest, isAttachPosted) => {
    stubVdiJobFailure(failingRequest)

    await expect(mountImportJob(IMPORT_VDI_PAYLOAD).run()).rejects.toMatchObject({ status: 500 })
    expect(hasRequested('POST', 'vbds')).toBe(isAttachPosted)
  })

  it('warns before the page unloads while the upload lasts', async () => {
    void mountImportJob(IMPORT_VDI_PAYLOAD).run()
    await nextTick()

    expect(isUnloadPrevented()).toBe(true)
  })
})

describe('errorMessage', () => {
  it('reports an import in progress', () => {
    const job = mountImportJob(IMPORT_VDI_PAYLOAD)

    expectJobRunning(job, job.t('job:import:in-progress'))
  })

  it('reports an import of another file in progress', () => {
    const { running, other, t } = mountConcurrentJobs(
      () => useXoVdiImportJob(IMPORT_VDI_PAYLOAD),
      () => useXoVdiImportJob({ ...IMPORT_VDI_PAYLOAD, file: createFile('other.raw'), name_label: 'Other disk' })
    )

    void running.run()

    expect(other.isRunning).toBe(true)
    expect(other.errorMessage).toBe(t('job:import:in-progress'))
  })

  itCannotRun([
    ...getVdiBaseCannotRunCases({
      mountWithoutPayload: () => mountImportJob(undefined),
      mountWith: overrides => mountImportJob({ ...IMPORT_VDI_PAYLOAD, ...overrides }),
    }),
    {
      name: 'reports a missing file',
      mountJob: () => mountImportJob({ ...IMPORT_VDI_PAYLOAD, file: undefined as unknown as File }),
      errorMessage: job => job.t('job:arg:file-required'),
    },
  ])

  itCanRun([{ name: 'can run with a complete payload', mountJob: () => mountImportJob(IMPORT_VDI_PAYLOAD) }])
})
