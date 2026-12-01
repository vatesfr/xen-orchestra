import type { FrontXoSr } from '@/modules/storage-repository/remote-resources/use-xo-sr-collection.ts'
import { type ImportVdiPayload, useXoVdiImportJob } from '@/modules/vdi/jobs/xo-vdi-import.job.ts'
import { createVm } from '@/test/create-vm.ts'
import { hasRequested, hasUploaded } from '@/test/fetch-requests.ts'
import { itCannotRun, itCanRun } from '@/test/job-cases.ts'
import { expectJobRunning } from '@/test/job-running.ts'
import { mountComposableWithI18n } from '@/test/mount-composable.ts'
import {
  SERVER_ERROR_RESPONSE,
  stubFetchResponse,
  stubFetchResponses,
  stubFetchServerError,
} from '@/test/stub-fetch-response.ts'
import { createFile } from '@core-test/create-file.ts'
import { isUnloadPrevented } from '@core-test/is-unload-prevented.ts'
import { VBD_MODE } from '@vates/types'
import { reactive } from 'vue'

const VM = createVm()

const PAYLOAD: ImportVdiPayload = {
  srId: 'sr-1' as FrontXoSr['id'],
  file: createFile(),
  name_label: 'My disk',
}

const VDI_ID = 'vdi-1'

function mountImportJob(payload: ImportVdiPayload | undefined) {
  return mountComposableWithI18n(() => useXoVdiImportJob(payload))
}

describe('run', () => {
  it.each([
    ['without description', PAYLOAD, 'srs/sr-1/vdis?raw=true&name_label=My+disk'],
    ['with an empty description', { ...PAYLOAD, name_description: '' }, 'srs/sr-1/vdis?raw=true&name_label=My+disk'],
    [
      'with its description',
      { ...PAYLOAD, name_description: 'Imported' },
      'srs/sr-1/vdis?raw=true&name_label=My+disk&name_description=Imported',
    ],
  ])('uploads the file as a RAW VDI of the SR %s, and resolves its id', async (_, payload, endpoint) => {
    stubFetchResponse(201, { id: VDI_ID })

    await expect(mountImportJob(payload).run()).resolves.toBe(VDI_ID)
    expect(hasUploaded(endpoint, PAYLOAD.file)).toBe(true)
  })

  it('attaches the imported VDI to the VM read-write', async () => {
    stubFetchResponse(201, { id: VDI_ID })

    await mountImportJob({ ...PAYLOAD, vm: VM.id }).run()

    expect(hasRequested('POST', 'vbds', { VM: VM.id, VDI: VDI_ID, mode: VBD_MODE.RW })).toBe(true)
  })

  it('attaches the imported VDI to no VM without one', async () => {
    stubFetchResponse(201, { id: VDI_ID })

    await mountImportJob(PAYLOAD).run()

    expect(hasRequested('POST', 'vbds')).toBe(false)
  })

  it('rejects with the upload error, without attaching the VDI', async () => {
    stubFetchServerError()

    await expect(mountImportJob({ ...PAYLOAD, vm: VM.id }).run()).rejects.toMatchObject({ status: 500 })
    expect(hasRequested('POST', 'vbds')).toBe(false)
  })

  it('rejects with the attach error once the VDI is imported', async () => {
    stubFetchResponses([201, { id: VDI_ID }], SERVER_ERROR_RESPONSE)

    await expect(mountImportJob({ ...PAYLOAD, vm: VM.id }).run()).rejects.toMatchObject({ status: 500 })
    expect(hasRequested('POST', 'vbds')).toBe(true)
  })

  it('warns before the page unloads while the upload lasts', () => {
    void mountImportJob(PAYLOAD).run()

    expect(isUnloadPrevented()).toBe(true)
  })
})

describe('errorMessage', () => {
  it('reports an import in progress', () => {
    const job = mountImportJob(PAYLOAD)

    expectJobRunning(job, job.t('job:import:in-progress'))
  })

  it('reports an import of another file in progress', () => {
    // Both imports share the job store of one app
    const { running, other, t } = mountComposableWithI18n(() => ({
      running: reactive(useXoVdiImportJob(PAYLOAD)),
      other: reactive(useXoVdiImportJob({ ...PAYLOAD, file: createFile('other.raw'), name_label: 'Other disk' })),
    }))

    void running.run()

    expect(other.isRunning).toBe(true)
    expect(other.errorMessage).toBe(t('job:import:in-progress'))
  })

  itCannotRun([
    {
      name: 'reports a missing payload',
      mountJob: () => mountImportJob(undefined),
      errorMessage: job => job.t('job:arg:missing-payload'),
    },
    {
      name: 'reports a missing SR',
      mountJob: () => mountImportJob({ ...PAYLOAD, srId: '' as FrontXoSr['id'] }),
      errorMessage: job => job.t('job:arg:sr-id-required'),
    },
    {
      name: 'reports a missing name',
      mountJob: () => mountImportJob({ ...PAYLOAD, name_label: '' }),
      errorMessage: job => job.t('job:arg:name-required'),
    },
    {
      name: 'reports a missing file',
      mountJob: () => mountImportJob({ ...PAYLOAD, file: undefined as unknown as File }),
      errorMessage: job => job.t('job:arg:file-required'),
    },
  ])

  itCanRun([{ name: 'can run with a complete payload', mountJob: () => mountImportJob(PAYLOAD) }])
})
