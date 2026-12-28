import { useAccountOtp } from '@/modules/account/composables/use-account-otp.composable.ts'
import { useXoUserOtpDisableJob } from '@/modules/account/jobs/xo-user-otp-disable.job.ts'
import { useXoUserOtpEnableJob } from '@/modules/account/jobs/xo-user-otp-enable.job.ts'
import { createApiError } from '@/test/create-api-error.ts'
import { createJobStub } from '@/test/create-job-result.ts'
import { createUser } from '@/test/create-user.ts'
import { mockOverlay, overlayMock } from '@/test/mock-overlay.ts'
import { mountComposable } from '@/test/mount-composable.ts'
import { silenceConsoleError } from '@/test/silence-console-error.ts'
import { KEEP_OVERLAY_OPEN } from '@core/packages/overlay/symbols.ts'
import type { XoUser } from '@vates/types'
import { ref } from 'vue'

type OverlayOptions = {
  events: {
    onConfirm: (payload: unknown) => Promise<unknown>
    onCancel: true
  }
}

const enableJob = createJobStub(useXoUserOtpEnableJob)

const disableJob = createJobStub(useXoUserOtpDisableJob)

mockOverlay()

beforeEach(() => {
  enableJob.reset()
  disableJob.reset()
  overlayMock.reset()

  silenceConsoleError()
})

const USER_WITH_OTP = createUser({ preferences: { otp: 'SECRET' } })

function mountOtp(user: XoUser = createUser()) {
  return mountComposable(() => useAccountOtp(user)).wrapper.vm
}

describe('isOtpEnabled', () => {
  it('is true when the user has an OTP secret', () => {
    expect(mountOtp(createUser({ preferences: { otp: 'SECRET' } })).isOtpEnabled).toBe(true)
  })

  it('is false when the user has no OTP secret', () => {
    expect(mountOtp(createUser({ preferences: {} })).isOtpEnabled).toBe(false)
  })

  it('follows the user', () => {
    const user = ref(createUser())
    const { wrapper } = mountComposable(() => useAccountOtp(user))

    user.value = createUser({ preferences: { otp: 'SECRET' } })

    expect(wrapper.vm.isOtpEnabled).toBe(true)
  })
})

describe('job state', () => {
  it.each([
    ['enable', createUser(), enableJob],
    ['disable', USER_WITH_OTP, disableJob],
  ])('follows the %s job, the one the user can run', (_label, user, job) => {
    job.setState({ canRun: false, isRunning: true, errorMessage: 'In progress' })

    expect(mountOtp(user)).toMatchObject({
      canEditOtp: false,
      isEditingOtp: true,
      editOtpErrorMessage: 'In progress',
    })
  })
})

it('opens the enable drawer with the user', () => {
  const user = createUser({ username: 'jane' })

  mountOtp(user).enableOtp()

  expect(overlayMock.getOverlay(0).open).toHaveBeenCalledWith({ props: { user, wrongCode: false } })
  expect(overlayMock.getOverlay(1).open).not.toHaveBeenCalled()
})

it('opens the disable modal', () => {
  mountOtp(USER_WITH_OTP).disableOtp()

  expect(overlayMock.getOverlay(1).open).toHaveBeenCalledWith({ props: { wrongCode: false } })
  expect(overlayMock.getOverlay(0).open).not.toHaveBeenCalled()
})

describe.each([
  { action: 'enableOtp', overlayIndex: 0, job: enableJob, payload: { secret: 'SECRET', otp: '123456' } },
  { action: 'disableOtp', overlayIndex: 1, job: disableJob, payload: { otp: '123456' } },
] as const)('$action', ({ action, overlayIndex, job, payload }) => {
  it('closes when it is cancelled', () => {
    mountOtp()

    expect(overlayMock.getOverlay<OverlayOptions>(overlayIndex).events.onCancel).toBe(true)
  })

  it('has no payload before it is confirmed', () => {
    mountOtp()

    expect(job.use.mock.calls[0][0].value).toBeUndefined()
  })

  it('runs its job with the confirmed payload, then closes', async () => {
    job.run.mockImplementation(async () => expect(job.use.mock.calls[0][0].value).toEqual(payload))
    mountOtp()

    const response = await overlayMock.getOverlay<OverlayOptions>(overlayIndex).events.onConfirm(payload)

    expect(job.run).toHaveBeenCalledOnce()
    expect(response).toBeUndefined()
  })

  it('stays open and tells the code is wrong until it is opened again', async () => {
    job.run.mockRejectedValue(createApiError(422))
    const otp = mountOtp()
    otp[action]()
    const { open, events } = overlayMock.getOverlay<OverlayOptions>(overlayIndex)
    const { props } = open.mock.calls[0][0]

    const response = await events.onConfirm(payload)

    expect(response).toBe(KEEP_OVERLAY_OPEN)
    expect(props.wrongCode).toBe(true)

    otp[action]()

    expect(props.wrongCode).toBe(false)
  })

  it('stays open without blaming the code for another error', async () => {
    job.run.mockRejectedValue(createApiError(500))
    mountOtp()[action]()
    const { open, events } = overlayMock.getOverlay<OverlayOptions>(overlayIndex)

    expect(await events.onConfirm(payload)).toBe(KEEP_OVERLAY_OPEN)
    expect(open.mock.calls[0][0].props.wrongCode).toBe(false)
  })
})
