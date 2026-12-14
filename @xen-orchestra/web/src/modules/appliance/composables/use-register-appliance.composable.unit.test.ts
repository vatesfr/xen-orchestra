import { useRegisterAppliance } from '@/modules/appliance/composables/use-register-appliance.composable.ts'
import {
  type RegisterApplianceCredentials,
  type RegisterAppliancePayload,
  useXoaRegisterJob,
} from '@/modules/appliance/jobs/xoa-register.job.ts'
import { useXoaPackages } from '@/modules/appliance/remote-resources/use-xoa-packages.ts'
import { useXoaRegistration } from '@/modules/appliance/remote-resources/use-xoa-registration.ts'
import { createApiError } from '@/test/create-api-error.ts'
import { createJobStub } from '@/test/create-job-result.ts'
import { mockOverlay, overlayMock } from '@/test/mock-overlay.ts'
import { mountComposable } from '@/test/mount-composable.ts'
import { silenceConsoleError } from '@/test/silence-console-error.ts'
import { mockedExport } from '@/test/spy-on-module.ts'
import { KEEP_OVERLAY_OPEN } from '@core/packages/overlay/symbols.ts'
import { HttpCodes } from '@core/types/http-codes.type.ts'
import { type Ref, ref } from 'vue'

type RegisterDrawerOverlay = {
  events: {
    onConfirm: (credentials: RegisterApplianceCredentials) => Promise<unknown>
    onCancel: true
  }
}

const registerJob = createJobStub(useXoaRegisterJob)

const registrationResource = mockedExport(useXoaRegistration)

const packagesResource = mockedExport(useXoaPackages)

const reloadRegistration = vi.fn()

const checkUpdates = vi.fn()

mockOverlay()

const PAYLOAD: RegisterApplianceCredentials = { email: 'admin@example.org', password: 'secret' }

const CURRENT_ACCOUNT = 'current@example.org'

beforeEach(() => {
  registerJob.reset()
  overlayMock.reset()

  reloadRegistration.mockReset()
  reloadRegistration.mockResolvedValue(undefined)
  registrationResource.mockReturnValue({ registrationEmail: ref(CURRENT_ACCOUNT), reloadRegistration })

  checkUpdates.mockReset()
  checkUpdates.mockResolvedValue(undefined)
  packagesResource.mockReturnValue({ checkUpdates })

  silenceConsoleError()
})

function mountRegisterAppliance(options?: { renew: boolean }) {
  return mountComposable(() => useRegisterAppliance(options)).wrapper.vm
}

function getDrawer() {
  return overlayMock.getOverlay<RegisterDrawerOverlay>()
}

// The reactive props the drawer was opened with
function findDrawerProps() {
  return getDrawer().open.mock.lastCall?.[0].props as { wrongCredentials: boolean; registeredAccount?: string }
}

function findRegisterPayload() {
  const [payload] = registerJob.use.mock.calls[0] as [Ref<RegisterAppliancePayload | undefined>]

  return payload.value
}

describe('job', () => {
  it('exposes whether the appliance is being registered', () => {
    registerJob.setState({ isRunning: true })

    expect(mountRegisterAppliance().isRegistering).toBe(true)
  })
})

describe('openRegisterApplianceDrawer', () => {
  it('opens the drawer without wrong credentials', () => {
    mountRegisterAppliance().openRegisterApplianceDrawer()

    expect(findDrawerProps().wrongCredentials).toBe(false)
  })

  it('gives no current account for a first registration', () => {
    mountRegisterAppliance().openRegisterApplianceDrawer()

    expect(findDrawerProps().registeredAccount).toBeUndefined()
  })

  it('gives the current account when asked to renew the registration', () => {
    mountRegisterAppliance({ renew: true }).openRegisterApplianceDrawer()

    expect(findDrawerProps().registeredAccount).toBe(CURRENT_ACCOUNT)
  })

  it('forgets the wrong credentials of a previous opening', async () => {
    registerJob.run.mockRejectedValue(createApiError(HttpCodes.UnprocessableEntity))
    const result = mountRegisterAppliance()
    result.openRegisterApplianceDrawer()
    await getDrawer().events.onConfirm(PAYLOAD)

    result.openRegisterApplianceDrawer()

    expect(findDrawerProps().wrongCredentials).toBe(false)
  })
})

describe('drawer', () => {
  it('has no payload before the drawer is confirmed', () => {
    mountRegisterAppliance()

    expect(findRegisterPayload()).toBeUndefined()
  })

  it('closes the drawer when it is cancelled', () => {
    mountRegisterAppliance()

    expect(getDrawer().events.onCancel).toBe(true)
  })

  it('registers with the confirmed credentials, then closes the drawer', async () => {
    registerJob.run.mockImplementation(async () => expect(findRegisterPayload()).toEqual({ ...PAYLOAD, renew: false }))
    mountRegisterAppliance()

    const response = await getDrawer().events.onConfirm(PAYLOAD)

    expect(registerJob.run).toHaveBeenCalledOnce()
    expect(response).toBeUndefined()
  })

  it('reloads the registration and checks the updates once registered', async () => {
    mountRegisterAppliance()

    await getDrawer().events.onConfirm(PAYLOAD)

    expect(reloadRegistration).toHaveBeenCalledOnce()
    expect(checkUpdates).toHaveBeenCalledOnce()
  })

  it('reloads nothing when the registration fails', async () => {
    registerJob.run.mockRejectedValue(createApiError(HttpCodes.InternalServerError))
    mountRegisterAppliance()

    await getDrawer().events.onConfirm(PAYLOAD)

    expect(reloadRegistration).not.toHaveBeenCalled()
    expect(checkUpdates).not.toHaveBeenCalled()
  })

  it('replaces the current registration when asked to renew it', async () => {
    registerJob.run.mockImplementation(async () => expect(findRegisterPayload()).toEqual({ ...PAYLOAD, renew: true }))
    mountRegisterAppliance({ renew: true })

    await getDrawer().events.onConfirm(PAYLOAD)

    expect(registerJob.run).toHaveBeenCalledOnce()
  })

  it('keeps the drawer open and shows the wrong credentials when the API answers 422', async () => {
    registerJob.run.mockRejectedValue(createApiError(HttpCodes.UnprocessableEntity))
    mountRegisterAppliance().openRegisterApplianceDrawer()

    const response = await getDrawer().events.onConfirm(PAYLOAD)

    expect(response).toBe(KEEP_OVERLAY_OPEN)
    expect(findDrawerProps().wrongCredentials).toBe(true)
  })

  it('keeps the drawer open without wrong credentials when the registration fails otherwise', async () => {
    registerJob.run.mockRejectedValue(createApiError(HttpCodes.InternalServerError))
    mountRegisterAppliance().openRegisterApplianceDrawer()

    const response = await getDrawer().events.onConfirm(PAYLOAD)

    expect(response).toBe(KEEP_OVERLAY_OPEN)
    expect(findDrawerProps().wrongCredentials).toBe(false)
  })

  it('forgets the wrong credentials when the drawer is confirmed again', async () => {
    registerJob.run.mockRejectedValueOnce(createApiError(HttpCodes.UnprocessableEntity))
    mountRegisterAppliance().openRegisterApplianceDrawer()
    await getDrawer().events.onConfirm(PAYLOAD)

    registerJob.run.mockReturnValue(new Promise(() => {}))
    void getDrawer().events.onConfirm(PAYLOAD)

    expect(findDrawerProps().wrongCredentials).toBe(false)
  })
})
