import { useEditAccountPassword } from '@/modules/account/composables/use-edit-account-password.composable.ts'
import {
  type ChangeXoUserPasswordPayload,
  useXoUserPasswordChangeJob,
} from '@/modules/account/jobs/xo-user-password-change.job.ts'
import { createApiError } from '@/test/create-api-error.ts'
import { createJobResult } from '@/test/create-job-result.ts'
import { t } from '@/test/i18n.ts'
import { mockOverlay, overlayMock } from '@/test/mock-overlay.ts'
import { mountComposable } from '@/test/mount-composable.ts'
import { silenceConsoleError } from '@/test/silence-console-error.ts'
import { mockedExport } from '@/test/spy-on-module.ts'
import { KEEP_OVERLAY_OPEN } from '@core/packages/overlay/symbols.ts'
import type { Ref } from 'vue'

type OverlayOptions = {
  events: {
    onConfirm: (payload: ChangeXoUserPasswordPayload) => Promise<unknown>
    onCancel: true
  }
}

const useChangeJob = mockedExport(useXoUserPasswordChangeJob)

const run = vi.fn()

mockOverlay()

const PAYLOAD: ChangeXoUserPasswordPayload = { oldPassword: 'old-password', newPassword: 'new-password' }

beforeEach(() => {
  useChangeJob.mockReturnValue(createJobResult(run))
  run.mockReset()
  overlayMock.reset()

  silenceConsoleError()
})

function mountEditPassword() {
  return mountComposable(() => useEditAccountPassword()).wrapper.vm
}

function getJobPayload() {
  return (useChangeJob.mock.calls[0] as [Ref<ChangeXoUserPasswordPayload | undefined>])[0]
}

it('has no payload before the drawer is confirmed', () => {
  mountEditPassword()

  expect(getJobPayload().value).toBeUndefined()
})

it('exposes whether the password can be changed, is being changed, and why it cannot be', () => {
  useChangeJob.mockReturnValue(createJobResult(run, { canRun: false, isRunning: true, errorMessage: 'In progress' }))

  const result = mountEditPassword()

  expect(result.canEditAccountPassword).toBe(false)
  expect(result.isEditingAccountPassword).toBe(true)
  expect(result.editAccountPasswordErrorMessage).toBe('In progress')
})

it('opens the drawer', () => {
  mountEditPassword().editAccountPassword()

  expect(overlayMock.getOverlay().open).toHaveBeenCalledOnce()
})

it('closes the drawer when it is cancelled', () => {
  mountEditPassword()

  expect(overlayMock.getOverlay<OverlayOptions>().events.onCancel).toBe(true)
})

describe('onConfirm', () => {
  it('runs the job with the confirmed payload, then closes the drawer', async () => {
    run.mockImplementation(async () => expect(getJobPayload().value).toEqual(PAYLOAD))
    mountEditPassword()

    const response = await overlayMock.getOverlay<OverlayOptions>().events.onConfirm(PAYLOAD)

    expect(run).toHaveBeenCalledOnce()
    expect(response).toBeUndefined()
  })

  it('keeps the drawer open when the job fails', async () => {
    run.mockRejectedValue(new Error('Wrong password'))
    mountEditPassword()

    const response = await overlayMock.getOverlay<OverlayOptions>().events.onConfirm(PAYLOAD)

    expect(response).toBe(KEEP_OVERLAY_OPEN)
  })

  it.each([
    [403, t('password-change-wrong-old-password')],
    [429, t('password-change-too-many-attempts')],
    [500, undefined],
  ])('gives the drawer the reason of a %i error, until it is opened again', async (status, errorMessage) => {
    run.mockRejectedValue(createApiError(status))
    const result = mountEditPassword()
    result.editAccountPassword()
    const { open, events } = overlayMock.getOverlay<OverlayOptions>()
    const { props } = open.mock.calls[0][0]

    await events.onConfirm(PAYLOAD)

    expect(props.errorMessage).toBe(errorMessage)

    result.editAccountPassword()

    expect(props.errorMessage).toBeUndefined()
  })
})
