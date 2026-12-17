import {
  type ImportVdiFromUrlPayload,
  useXoVdiImportFromUrlJob,
} from '@/modules/vdi/jobs/xo-vdi-import-from-url.job.ts'
import { fetchPost } from '@/shared/utils/fetch.util.ts'
import { itCannotRun, itCanRun, itRejectsWithRequestError } from '@/test/job-cases.ts'
import { mountConcurrentJobs } from '@/test/job-running.ts'
import { mockXoCollections, xoCollectionsMock } from '@/test/mock-xo-collections.ts'
import { currentUserMock } from '@/test/mock-xo-current-user.ts'
import { answerPostsWithTask, mockXoTaskUtils, taskUtilsMock } from '@/test/mock-xo-task-utils.ts'
import { mountComposableWithI18n } from '@/test/mount-composable.ts'
import { mockedExport } from '@/test/spy-on-module.ts'
import {
  createVdiUrlImportPrivilege,
  getVdiBaseCannotRunCases,
  IMPORT_VDI_FROM_URL_PAYLOAD,
  VDI_FORM_ISO_SR,
  VDI_FORM_VDI_ID,
} from '@/test/vdi-form-fixtures.ts'

const IMPORT_ENDPOINT = `srs/${VDI_FORM_ISO_SR.id}/actions/import_vdi_from_url`

const { url, name_label } = IMPORT_VDI_FROM_URL_PAYLOAD

const post = mockedExport(fetchPost)

const { monitorTask } = taskUtilsMock

// The task collection would open an SSE subscription
mockXoTaskUtils()

mockXoCollections('sr')

beforeEach(() => {
  xoCollectionsMock.reset()
  xoCollectionsMock.srs.value = [VDI_FORM_ISO_SR]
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
    const { running, other } = mountConcurrentJobs(
      () => useXoVdiImportFromUrlJob(IMPORT_VDI_FROM_URL_PAYLOAD),
      () => useXoVdiImportFromUrlJob({ ...IMPORT_VDI_FROM_URL_PAYLOAD, name_label: 'Other ISO' })
    )

    void running.run()

    expect(other.canRun).toBe(true)
    expect(other.errorMessage).toBeUndefined()
  })

  itCannotRun([
    ...getVdiBaseCannotRunCases({
      mountWithoutPayload: () => mountImportJob(undefined),
      mountWith: overrides => mountImportJob({ ...IMPORT_VDI_FROM_URL_PAYLOAD, ...overrides }),
    }),
    {
      name: 'reports a missing URL',
      mountJob: () => mountImportJob({ ...IMPORT_VDI_FROM_URL_PAYLOAD, url: '' }),
      errorMessage: job => job.t('job:arg:url-required'),
    },
  ])

  itCanRun([{ name: 'can run with a complete payload', mountJob: () => mountImportJob(IMPORT_VDI_FROM_URL_PAYLOAD) }])
})

describe('isRestricted', () => {
  it.each([
    ['is set for a user not allowed to import a URL to the SR', [], true],
    ['is not set for a user allowed to import a URL to the SR', [createVdiUrlImportPrivilege()], false],
  ])('%s', (_, privileges, isRestricted) => {
    currentUserMock.logInUser(privileges)

    const job = mountImportJob(IMPORT_VDI_FROM_URL_PAYLOAD)

    expect(job.isRestricted).toBe(isRestricted)
    expect(job.canRun).toBe(!isRestricted)
  })

  it('is not set for an SR that is not known: the server decides', () => {
    xoCollectionsMock.srs.value = []
    currentUserMock.logInUser()

    expect(mountImportJob(IMPORT_VDI_FROM_URL_PAYLOAD).isRestricted).toBe(false)
  })
})
