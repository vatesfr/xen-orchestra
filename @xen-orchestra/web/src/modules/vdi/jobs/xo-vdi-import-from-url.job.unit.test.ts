import type { FrontXoSr } from '@/modules/storage-repository/remote-resources/use-xo-sr-collection.ts'
import {
  type ImportVdiFromUrlPayload,
  useXoVdiImportFromUrlJob,
} from '@/modules/vdi/jobs/xo-vdi-import-from-url.job.ts'
import { fetchPost } from '@/shared/utils/fetch.util.ts'
import { itCannotRun, itCanRun, itRejectsWithRequestError } from '@/test/job-cases.ts'
import { answerPostsWithTask, mockXoTaskUtils, taskUtilsMock } from '@/test/mock-xo-task-utils.ts'
import { mountComposableWithI18n } from '@/test/mount-composable.ts'
import { mockedExport } from '@/test/spy-on-module.ts'
import { IMPORT_VDI_FROM_URL_PAYLOAD, VDI_FORM_ISO_SR, VDI_FORM_VDI_ID } from '@/test/vdi-form-fixtures.ts'
import { reactive } from 'vue'

const IMPORT_ENDPOINT = `srs/${VDI_FORM_ISO_SR.id}/actions/import_vdi_from_url`

const { url, name_label } = IMPORT_VDI_FROM_URL_PAYLOAD

const post = mockedExport(fetchPost)

const { monitorTask } = taskUtilsMock

// The task collection would open an SSE subscription
mockXoTaskUtils()

beforeEach(() => {
  taskUtilsMock.reset()
  monitorTask.mockResolvedValue({ id: VDI_FORM_VDI_ID })

  answerPostsWithTask(post)
})

function mountImportJob(payload: ImportVdiFromUrlPayload | undefined) {
  return mountComposableWithI18n(() => useXoVdiImportFromUrlJob(payload))
}

describe('run', () => {
  it.each([
    ['without description', {}, {}],
    ['without its empty description', { name_description: '' }, {}],
    ['with its description', { name_description: 'Installer' }, { name_description: 'Installer' }],
  ])('asks the server to import the URL into the SR %s', async (_, description, expectedDescription) => {
    await mountImportJob({ ...IMPORT_VDI_FROM_URL_PAYLOAD, ...description }).run()

    expect(post).toHaveBeenCalledWith(IMPORT_ENDPOINT, { url, name_label, ...expectedDescription })
  })

  it('waits for the import task and resolves the id of the imported VDI', async () => {
    await expect(mountImportJob(IMPORT_VDI_FROM_URL_PAYLOAD).run()).resolves.toBe(VDI_FORM_VDI_ID)
    expect(monitorTask).toHaveBeenCalledWith(`task-of-${IMPORT_ENDPOINT}`)
  })

  itRejectsWithRequestError('propagates the error of the request', {
    request: post,
    errorMessage: 'import not started',
    run: () => mountImportJob(IMPORT_VDI_FROM_URL_PAYLOAD).run(),
    expectAfter: () => expect(monitorTask).not.toHaveBeenCalled(),
  })

  itRejectsWithRequestError('fails when the import task fails', {
    request: monitorTask,
    errorMessage: 'failed to download https://example.com',
    run: () => mountImportJob(IMPORT_VDI_FROM_URL_PAYLOAD).run(),
  })
})

describe('errorMessage', () => {
  it('lets another import start while one is running', () => {
    post.mockReturnValue(new Promise(() => {}))
    // Both imports share the job store of one app
    const { running, other } = mountComposableWithI18n(() => ({
      running: reactive(useXoVdiImportFromUrlJob(IMPORT_VDI_FROM_URL_PAYLOAD)),
      other: reactive(useXoVdiImportFromUrlJob({ ...IMPORT_VDI_FROM_URL_PAYLOAD, name_label: 'Other ISO' })),
    }))

    void running.run()

    expect(other.canRun).toBe(true)
    expect(other.errorMessage).toBeUndefined()
  })

  itCannotRun([
    {
      name: 'reports a missing payload',
      mountJob: () => mountImportJob(undefined),
      errorMessage: job => job.t('job:arg:missing-payload'),
    },
    {
      name: 'reports a missing SR',
      mountJob: () => mountImportJob({ ...IMPORT_VDI_FROM_URL_PAYLOAD, srId: '' as FrontXoSr['id'] }),
      errorMessage: job => job.t('job:arg:sr-id-required'),
    },
    {
      name: 'reports a missing name',
      mountJob: () => mountImportJob({ ...IMPORT_VDI_FROM_URL_PAYLOAD, name_label: '' }),
      errorMessage: job => job.t('job:arg:name-required'),
    },
    {
      name: 'reports a missing URL',
      mountJob: () => mountImportJob({ ...IMPORT_VDI_FROM_URL_PAYLOAD, url: '' }),
      errorMessage: job => job.t('job:arg:url-required'),
    },
  ])

  itCanRun([{ name: 'can run with a complete payload', mountJob: () => mountImportJob(IMPORT_VDI_FROM_URL_PAYLOAD) }])
})
