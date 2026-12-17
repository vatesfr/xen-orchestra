import type { FrontXoPbd } from '@/modules/pbd/remote-resources/use-xo-pbd-collection.ts'
import type { FrontXoSr } from '@/modules/storage-repository/remote-resources/use-xo-sr-collection.ts'
import VdiCreateOrImportDrawer from '@/modules/vdi/components/drawer/VdiCreateOrImportDrawer.vue'
import { useVdiCreateOrImport } from '@/modules/vdi/composables/use-vdi-create-or-import.composable.ts'
import type { VdiCreateOrImportPayload } from '@/modules/vdi/form/use-vdi-create-or-import-form.ts'
import { useXoVdiCreateJob } from '@/modules/vdi/jobs/xo-vdi-create.job.ts'
import { useXoVdiImportFromUrlJob } from '@/modules/vdi/jobs/xo-vdi-import-from-url.job.ts'
import { useXoVdiImportJob } from '@/modules/vdi/jobs/xo-vdi-import.job.ts'
import type { VdiTarget } from '@/modules/vdi/utils/vdi-target.util.ts'
import { createJobStub } from '@/test/create-job-result.ts'
import { createPbd } from '@/test/create-pbd.ts'
import { ISO_SR_FIELDS } from '@/test/create-sr.ts'
import { createDetachedJobRun } from '@/test/detached-selection-job.ts'
import { overlayMock, mockOverlay } from '@/test/mock-overlay.ts'
import { mockXoCollections, xoCollectionsMock } from '@/test/mock-xo-collections.ts'
import { currentUserMock } from '@/test/mock-xo-current-user.ts'
import { mountComposableWithI18n } from '@/test/mount-composable.ts'
import { silenceConsoleError } from '@/test/silence-console-error.ts'
import {
  EMPTY_VDI_PAYLOAD,
  EMPTY_VDI_RESULT,
  IMPORT_VDI_FROM_URL_PAYLOAD,
  IMPORT_VDI_FROM_URL_RESULT,
  IMPORT_VDI_PAYLOAD,
  IMPORT_VDI_RESULT,
  createVdiUrlImportPrivilege,
  VDI_FORM_ISO_SR,
  VDI_FORM_ISO_SR_TARGET,
  VDI_FORM_SR,
  VDI_FORM_SR_TARGET,
  VDI_FORM_VDI_ID,
  VDI_FORM_VM,
} from '@/test/vdi-form-fixtures.ts'
import type { Component, Ref } from 'vue'

type OverlayOptions = {
  component: () => Promise<{ default: Component }>
  events: {
    onConfirm: (result: VdiCreateOrImportPayload) => unknown
    onCancel: true
  }
}

const createJob = createJobStub(useXoVdiCreateJob)

const createRun = createDetachedJobRun(createJob.run)

const importJob = createJobStub(useXoVdiImportJob)

const importFromUrlJob = createJobStub(useXoVdiImportFromUrlJob)

const JOBS = [createJob, importJob, importFromUrlJob]

mockOverlay()

mockXoCollections('host', 'sr', 'pbd')

const PLUGGED_PBD = createPbd({ SR: VDI_FORM_SR.id })

const UNPLUGGED_PBD = createPbd({ id: 'pbd-unplugged' as FrontXoPbd['id'], SR: VDI_FORM_SR.id, attached: false })

beforeEach(() => {
  createJob.reset()
  importJob.reset()
  importFromUrlJob.reset()
  overlayMock.reset()
  xoCollectionsMock.reset()
  xoCollectionsMock.pbds.value = [PLUGGED_PBD, UNPLUGGED_PBD]

  silenceConsoleError()
})

function mountVdiCreateOrImport(target: VdiTarget = { vm: VDI_FORM_VM }) {
  return mountComposableWithI18n(() => useVdiCreateOrImport(target))
}

// The SR of the form as a target, connected to its host unless `overrides` tells otherwise
function createSrTarget(overrides: Partial<FrontXoSr> = {}): VdiTarget {
  return { sr: { ...VDI_FORM_SR, $PBDs: [PLUGGED_PBD.id], ...overrides } }
}

// The payload the job was given when the composable used it, read when the job runs
function getJobPayload(job: (typeof JOBS)[number]) {
  return (job.use.mock.calls[0] as [Ref<unknown>])[0]
}

function getOverlay() {
  return overlayMock.getOverlay<OverlayOptions>()
}

describe('isCreatingVdi', () => {
  it('is true while the creation runs', () => {
    createJob.setState({ isRunning: true })

    expect(mountVdiCreateOrImport().isCreatingVdi).toBe(true)
  })
})

describe('canOpenCreateOrImportDrawer', () => {
  it('lets a VM take a new VDI', () => {
    const result = mountVdiCreateOrImport()

    expect(result.canOpenCreateOrImportDrawer).toBe(true)
    expect(result.openCreateOrImportDrawerErrorMessage).toBeUndefined()
  })

  it.each([
    ['a connected SR', createSrTarget()],
    ['a partially connected SR', createSrTarget({ $PBDs: [PLUGGED_PBD.id, UNPLUGGED_PBD.id] })],
    ['a connected ISO SR', createSrTarget(ISO_SR_FIELDS)],
  ])('lets %s take a new VDI', (_, target) => {
    const result = mountVdiCreateOrImport(target)

    expect(result.canOpenCreateOrImportDrawer).toBe(true)
    expect(result.openCreateOrImportDrawerErrorMessage).toBeUndefined()
  })

  it.each([
    ['an SR of another type holding ISOs', createSrTarget({ content_type: 'iso' }), 'sr-is-unwritable'],
    ['the tools SR', createSrTarget({ ...ISO_SR_FIELDS, is_tools_sr: true }), 'sr-is-unwritable'],
    ['an ISO SR without PBD', createSrTarget({ ...ISO_SR_FIELDS, $PBDs: [] }), 'sr-is-disconnected'],
    ['an SR without size', createSrTarget({ size: 0 }), 'sr-is-unwritable'],
    ['an SR without PBD', createSrTarget({ $PBDs: [] }), 'sr-is-disconnected'],
    ['an SR whose PBDs are all unplugged', createSrTarget({ $PBDs: [UNPLUGGED_PBD.id] }), 'sr-is-disconnected'],
  ])('refuses %s and tells why', (_, target, key) => {
    const result = mountVdiCreateOrImport(target)

    expect(result.canOpenCreateOrImportDrawer).toBe(false)
    expect(result.openCreateOrImportDrawerErrorMessage).toBe(result.t(key))
  })

  it('does not refuse an SR as disconnected while its PBDs load', () => {
    xoCollectionsMock.arePbdsReady.value = false

    const result = mountVdiCreateOrImport(createSrTarget({ $PBDs: [] }))

    expect(result.canOpenCreateOrImportDrawer).toBe(true)
    expect(result.openCreateOrImportDrawerErrorMessage).toBeUndefined()
  })

  it('tells that an SR both unwritable and disconnected is unwritable', () => {
    const result = mountVdiCreateOrImport(createSrTarget({ size: 0, $PBDs: [] }))

    expect(result.openCreateOrImportDrawerErrorMessage).toBe(result.t('sr-is-unwritable'))
  })
})

describe('isOpenCreateOrImportDrawerRestricted', () => {
  beforeEach(() => {
    xoCollectionsMock.srs.value = [VDI_FORM_SR]
  })

  it('is not set for an admin', () => {
    expect(mountVdiCreateOrImport().isOpenCreateOrImportDrawerRestricted).toBe(false)
  })

  it('is set for a user allowed neither to create nor to import a VDI', () => {
    currentUserMock.logInUser()

    expect(mountVdiCreateOrImport().isOpenCreateOrImportDrawerRestricted).toBe(true)
  })

  it.each([
    ['is set for a user not allowed to import a URL into an ISO SR', [], true],
    ['is not set for a user allowed to import a URL into an ISO SR', [createVdiUrlImportPrivilege()], false],
  ])('%s', (_, privileges, isRestricted) => {
    xoCollectionsMock.srs.value = [VDI_FORM_ISO_SR]
    currentUserMock.logInUser(privileges)

    expect(mountVdiCreateOrImport(VDI_FORM_ISO_SR_TARGET).isOpenCreateOrImportDrawerRestricted).toBe(isRestricted)
  })
})

describe('openCreateOrImportDrawer', () => {
  it('opens the VDI drawer on the VM', async () => {
    mountVdiCreateOrImport().openCreateOrImportDrawer()

    expect((await getOverlay().component()).default).toBe(VdiCreateOrImportDrawer)
    expect(getOverlay().open.mock.lastCall?.[0].props).toEqual({ target: { vm: VDI_FORM_VM }, isImportRunning: false })
  })

  it('opens the VDI drawer on the SR', () => {
    mountVdiCreateOrImport(VDI_FORM_SR_TARGET).openCreateOrImportDrawer()

    expect(getOverlay().open.mock.lastCall?.[0].props).toMatchObject({ target: VDI_FORM_SR_TARGET })
  })

  it('tells the drawer that an import runs', () => {
    importJob.setState({ isRunning: true })

    mountVdiCreateOrImport().openCreateOrImportDrawer()

    expect(getOverlay().open.mock.lastCall?.[0].props).toMatchObject({ isImportRunning: true })
  })
})

describe('onConfirm', () => {
  it('has no payload before the drawer is confirmed', () => {
    mountVdiCreateOrImport()

    expect(JOBS.map(job => getJobPayload(job).value)).toEqual([undefined, undefined, undefined])
  })

  it('closes the drawer when it is cancelled', () => {
    mountVdiCreateOrImport()

    expect(getOverlay().events.onCancel).toBe(true)
  })

  it.each([
    ['creates the empty VDI', EMPTY_VDI_RESULT, createJob, EMPTY_VDI_PAYLOAD],
    ['imports the file', IMPORT_VDI_RESULT, importJob, IMPORT_VDI_PAYLOAD],
    ['imports from the URL', IMPORT_VDI_FROM_URL_RESULT, importFromUrlJob, IMPORT_VDI_FROM_URL_PAYLOAD],
  ])('%s in the background with the confirmed payload, and closes the drawer', (_, result, job, payload) => {
    job.run.mockImplementation(() => {
      expect(getJobPayload(job).value).toEqual(payload)
    })
    mountVdiCreateOrImport().openCreateOrImportDrawer()

    const response = getOverlay().events.onConfirm(result)

    expect(job.run).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ detached: true }))
    expect(JOBS.filter(otherJob => otherJob !== job).flatMap(otherJob => otherJob.run.mock.calls)).toEqual([])
    expect(response).toBeUndefined()
  })

  const CREATION_ERROR = new Error('Creation failed')

  it.each([
    [
      'logs the failure when the creation is rejected',
      { status: 'rejected', reason: CREATION_ERROR },
      [['Failed to create VDI', CREATION_ERROR]],
    ],
    ['logs nothing when the VDI is created', { status: 'fulfilled', value: VDI_FORM_VDI_ID }, []],
  ])('%s', (_, settledResult, expectedLogs) => {
    const consoleError = silenceConsoleError()
    createRun.mockSuccess([settledResult as PromiseSettledResult<unknown>])
    mountVdiCreateOrImport().openCreateOrImportDrawer()

    getOverlay().events.onConfirm(EMPTY_VDI_RESULT)

    expect(consoleError.mock.calls).toEqual(expectedLogs)
  })
})
