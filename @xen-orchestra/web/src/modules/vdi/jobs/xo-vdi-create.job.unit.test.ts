import { type NewVdiPayload, useXoVdiCreateJob } from '@/modules/vdi/jobs/xo-vdi-create.job.ts'
import { hasRequested } from '@/test/fetch-requests.ts'
import { itCannotRun, itCanRun, itReportsEachResult } from '@/test/job-cases.ts'
import { expectJobRunning } from '@/test/job-running.ts'
import { mockXoCollections, xoCollectionsMock } from '@/test/mock-xo-collections.ts'
import { currentUserMock } from '@/test/mock-xo-current-user.ts'
import { mountComposableWithI18n } from '@/test/mount-composable.ts'
import {
  createEmptyVdiPrivilege,
  DETACHED_EMPTY_VDI_PAYLOAD,
  EMPTY_VDI_PAYLOAD,
  getVdiAttachBody,
  getVdiBaseCannotRunCases,
  stubVdiCreated,
  stubVdiJobFailure,
  VDI_ATTACH_PRIVILEGE,
  VDI_FORM_SR,
  VDI_FORM_VDI_ID,
} from '@/test/vdi-form-fixtures.ts'
import { VBD_MODE } from '@vates/types'

mockXoCollections('sr')

beforeEach(() => {
  xoCollectionsMock.reset()
  xoCollectionsMock.srs.value = [VDI_FORM_SR]
})

function mountCreateJob(payloads: NewVdiPayload[]) {
  return mountComposableWithI18n(() => useXoVdiCreateJob(payloads))
}

// The body the job posts to `vdis`, in its key order
function vdiBody({ name_description, read_only }: { name_description?: string; read_only?: true } = {}) {
  return {
    srId: EMPTY_VDI_PAYLOAD.srId,
    name_label: EMPTY_VDI_PAYLOAD.name_label,
    virtual_size: EMPTY_VDI_PAYLOAD.virtual_size,
    other_config: {},
    name_description,
    read_only,
  }
}

async function runCreateJob(payloads: NewVdiPayload[]) {
  stubVdiCreated()

  return mountCreateJob(payloads).run()
}

describe('run', () => {
  it.each([
    ['without description', undefined, undefined],
    ['with an empty description, left out', '', undefined],
    ['with its description', 'Data', 'Data'],
  ])('creates the VDI on the SR %s', async (_, name_description, sentDescription) => {
    await runCreateJob([{ ...DETACHED_EMPTY_VDI_PAYLOAD, name_description }])

    expect(hasRequested('POST', 'vdis', vdiBody({ name_description: sentDescription }))).toBe(true)
  })

  it('creates the VDI read-only, and attaches it read-only', async () => {
    await runCreateJob([{ ...EMPTY_VDI_PAYLOAD, read_only: true }])

    expect(hasRequested('POST', 'vdis', vdiBody({ read_only: true }))).toBe(true)
    expect(hasRequested('POST', 'vbds', getVdiAttachBody(VBD_MODE.RO))).toBe(true)
  })

  it.each([
    ['without saying if it is bootable', undefined],
    ['bootable', true],
    ['not bootable', false],
  ])('attaches the created VDI to the VM read-write, %s', async (_, bootable) => {
    await runCreateJob([{ ...EMPTY_VDI_PAYLOAD, bootable }])

    expect(hasRequested('POST', 'vdis', vdiBody())).toBe(true)
    expect(hasRequested('POST', 'vbds', getVdiAttachBody(VBD_MODE.RW, bootable))).toBe(true)
  })

  it('attaches the created VDI to no VM without one', async () => {
    await runCreateJob([DETACHED_EMPTY_VDI_PAYLOAD])

    expect(hasRequested('POST', 'vbds')).toBe(false)
  })

  it('resolves the id of each created VDI', async () => {
    expect(await runCreateJob([EMPTY_VDI_PAYLOAD])).toEqual([{ status: 'fulfilled', value: VDI_FORM_VDI_ID }])
  })

  it.each([
    ['the creation error, without attaching the VDI', 'creation', false],
    ['the attach error once the VDI is created', 'attachment', true],
  ] as const)('rejects with %s', async (_, failingRequest, isAttachPosted) => {
    stubVdiJobFailure(failingRequest)

    expect(await mountCreateJob([EMPTY_VDI_PAYLOAD]).run()).toMatchObject([
      { status: 'rejected', reason: { status: 500 } },
    ])
    expect(hasRequested('POST', 'vbds')).toBe(isAttachPosted)
  })

  itReportsEachResult({
    subject: 'VDI',
    request: { mockRejectedValueOnce: error => stubVdiCreated().mockRejectedValueOnce(error) },
    errorMessage: 'Network failure',
    run: () =>
      mountCreateJob([DETACHED_EMPTY_VDI_PAYLOAD, { ...DETACHED_EMPTY_VDI_PAYLOAD, name_label: 'Other VDI' }]).run(),
    fulfilledValue: VDI_FORM_VDI_ID,
  })
})

describe('errorMessage', () => {
  it('reports a creation in progress', () => {
    const job = mountCreateJob([EMPTY_VDI_PAYLOAD])

    expectJobRunning(job, job.t('job:create:in-progress'))
  })

  itCannotRun([
    ...getVdiBaseCannotRunCases({
      mountWithoutPayload: () => mountCreateJob([]),
      mountWith: overrides => mountCreateJob([{ ...EMPTY_VDI_PAYLOAD, ...overrides }]),
    }),
    ...[0, -1, NaN].map(virtual_size => ({
      name: `reports a missing allocated space for a size of ${virtual_size}`,
      mountJob: () => mountCreateJob([{ ...EMPTY_VDI_PAYLOAD, virtual_size }]),
      errorMessage: (job: ReturnType<typeof mountCreateJob>) => job.t('job:arg:allocated-space-required'),
    })),
    {
      name: 'reports the error of any payload, not only the first one',
      mountJob: () => mountCreateJob([EMPTY_VDI_PAYLOAD, { ...EMPTY_VDI_PAYLOAD, name_label: '' }]),
      errorMessage: job => job.t('job:arg:name-required'),
    },
  ])

  itCanRun([{ name: 'can run with complete payloads', mountJob: () => mountCreateJob([EMPTY_VDI_PAYLOAD]) }])
})

describe('isRestricted', () => {
  it.each([
    ['is set for a user not allowed to create a VDI on the SR', [], true],
    ['is not set for a user allowed to create a VDI on the SR', [createEmptyVdiPrivilege()], false],
  ])('%s', (_, privileges, isRestricted) => {
    currentUserMock.logInUser(privileges)

    const job = mountCreateJob([DETACHED_EMPTY_VDI_PAYLOAD])

    expect(job.isRestricted).toBe(isRestricted)
    expect(job.canRun).toBe(!isRestricted)
  })

  it('is not set for an SR that is not known: the server decides', () => {
    xoCollectionsMock.srs.value = []
    currentUserMock.logInUser()

    expect(mountCreateJob([DETACHED_EMPTY_VDI_PAYLOAD]).isRestricted).toBe(false)
  })

  it.each([
    ['is set for a user not allowed to attach the VDI to the VM', [createEmptyVdiPrivilege()], true],
    [
      'is not set for a user also allowed to attach the VDI to the VM',
      [createEmptyVdiPrivilege(), VDI_ATTACH_PRIVILEGE],
      false,
    ],
  ])('%s', (_, privileges, isRestricted) => {
    currentUserMock.logInUser(privileges)

    expect(mountCreateJob([EMPTY_VDI_PAYLOAD]).isRestricted).toBe(isRestricted)
  })
})
