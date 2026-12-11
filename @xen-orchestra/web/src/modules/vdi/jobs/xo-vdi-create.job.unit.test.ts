import type { FrontXoSr } from '@/modules/storage-repository/remote-resources/use-xo-sr-collection.ts'
import { type NewVdiPayload, useXoVdiCreateJob } from '@/modules/vdi/jobs/xo-vdi-create.job.ts'
import { hasRequested } from '@/test/fetch-requests.ts'
import { itCannotRun, itCanRun, itReportsEachResult } from '@/test/job-cases.ts'
import { expectJobRunning } from '@/test/job-running.ts'
import { mountComposableWithI18n } from '@/test/mount-composable.ts'
import {
  DETACHED_EMPTY_VDI_PAYLOAD,
  EMPTY_VDI_PAYLOAD,
  getVdiAttachBody,
  stubVdiCreated,
  stubVdiJobFailure,
  VDI_FORM_VDI_ID,
} from '@/test/vdi-form-fixtures.ts'
import { VBD_MODE } from '@vates/types'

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
    {
      name: 'reports a missing payload',
      mountJob: () => mountCreateJob([]),
      errorMessage: job => job.t('job:arg:missing-payload'),
    },
    {
      name: 'reports a missing SR',
      mountJob: () => mountCreateJob([{ ...EMPTY_VDI_PAYLOAD, srId: '' as FrontXoSr['id'] }]),
      errorMessage: job => job.t('job:arg:sr-id-required'),
    },
    {
      name: 'reports a missing name',
      mountJob: () => mountCreateJob([{ ...EMPTY_VDI_PAYLOAD, name_label: '' }]),
      errorMessage: job => job.t('job:arg:name-required'),
    },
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
