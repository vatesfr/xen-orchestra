import { useEditAccount } from '@/modules/account/composables/use-edit-account.composable.ts'
import { type EditXoUserPayload, useXoUserEditJob } from '@/modules/user/jobs/xo-user-edit.job.ts'
import { createApiError } from '@/test/create-api-error.ts'
import { createJobResult } from '@/test/create-job-result.ts'
import { createUser } from '@/test/create-user.ts'
import { mockOverlay, overlayMock } from '@/test/mock-overlay.ts'
import { currentUserMock } from '@/test/mock-xo-current-user.ts'
import { mountComposable } from '@/test/mount-composable.ts'
import { silenceConsoleError } from '@/test/silence-console-error.ts'
import { mockedExport } from '@/test/spy-on-module.ts'
import { KEEP_OVERLAY_OPEN } from '@core/packages/overlay/symbols.ts'
import type { XoUser } from '@vates/types'
import { type Ref, ref } from 'vue'

type OverlayOptions = {
  events: {
    onConfirm: (payload: EditXoUserPayload) => Promise<unknown>
    onCancel: true
  }
}

const useEditJob = mockedExport(useXoUserEditJob)

const run = vi.fn()

mockOverlay()

const PAYLOAD: EditXoUserPayload = { name: 'jane@example.org', firstname: 'Jane', lastname: 'Doe' }

beforeEach(() => {
  useEditJob.mockReturnValue(createJobResult(run))
  run.mockReset()
  overlayMock.reset()

  silenceConsoleError()
})

function mountEditAccount(user: XoUser = createUser()) {
  return mountComposable(() => useEditAccount(user)).wrapper.vm
}

function getJobArgs() {
  const [user, payload] = useEditJob.mock.calls[0] as [Ref<XoUser>, Ref<EditXoUserPayload | undefined>]

  return { user, payload }
}

describe('job', () => {
  it('runs on the user', () => {
    const user = createUser({ username: 'jane' })
    mountEditAccount(user)

    expect(getJobArgs().user.value).toEqual(user)
  })

  it('has no payload before the drawer is confirmed', () => {
    mountEditAccount()

    expect(getJobArgs().payload.value).toBeUndefined()
  })

  it('exposes whether the account can be edited, is being edited, and why it cannot be', () => {
    useEditJob.mockReturnValue(createJobResult(run, { canRun: false, isRunning: true, errorMessage: 'In progress' }))

    const result = mountEditAccount()

    expect(result.canEditAccount).toBe(false)
    expect(result.isEditingAccount).toBe(true)
    expect(result.editAccountErrorMessage).toBe('In progress')
  })
})

describe('editAccount', () => {
  it('opens the drawer with the user', () => {
    const user = createUser({ username: 'jane' })

    mountEditAccount(user).editAccount()

    expect(overlayMock.getOverlay().open).toHaveBeenCalledWith({ props: expect.objectContaining({ user }) })
  })

  it('opens the drawer with the latest user', () => {
    const user = ref(createUser({ username: 'jane' }))
    const { wrapper } = mountComposable(() => useEditAccount(user))
    const updatedUser = createUser({ username: 'jane.doe' })

    user.value = updatedUser
    wrapper.vm.editAccount()

    expect(overlayMock.getOverlay().open).toHaveBeenCalledWith({
      props: expect.objectContaining({ user: updatedUser }),
    })
  })

  it('closes the drawer when it is cancelled', () => {
    mountEditAccount()

    expect(overlayMock.getOverlay<OverlayOptions>().events.onCancel).toBe(true)
  })
})

describe('onConfirm', () => {
  it('runs the job with the confirmed payload, then closes the drawer', async () => {
    run.mockImplementation(async () => expect(getJobArgs().payload.value).toEqual(PAYLOAD))
    mountEditAccount()

    const response = await overlayMock.getOverlay<OverlayOptions>().events.onConfirm(PAYLOAD)

    expect(run).toHaveBeenCalledOnce()
    expect(response).toBeUndefined()
  })

  it('closes the drawer without running the job when nothing was changed', async () => {
    mountEditAccount()

    const response = await overlayMock.getOverlay<OverlayOptions>().events.onConfirm({})

    expect(run).not.toHaveBeenCalled()
    expect(response).toBeUndefined()
  })

  it('keeps the drawer open when the job fails', async () => {
    run.mockRejectedValue(new Error('Edition failed'))
    mountEditAccount()

    const response = await overlayMock.getOverlay<OverlayOptions>().events.onConfirm(PAYLOAD)

    expect(response).toBe(KEEP_OVERLAY_OPEN)
  })

  it('tells the drawer when the username or the email is already used, until it is opened again', async () => {
    run.mockRejectedValue(createApiError(409))
    const result = mountEditAccount()
    result.editAccount()
    const { open, events } = overlayMock.getOverlay<OverlayOptions>()
    const { props } = open.mock.calls[0][0]

    const response = await events.onConfirm(PAYLOAD)

    expect(response).toBe(KEEP_OVERLAY_OPEN)
    expect(props.alreadyExists).toBe(true)

    result.editAccount()

    expect(props.alreadyExists).toBe(false)
  })

  it('does not blame the username or the email for another error', async () => {
    run.mockRejectedValue(createApiError(500))
    mountEditAccount().editAccount()
    const { open, events } = overlayMock.getOverlay<OverlayOptions>()

    await events.onConfirm(PAYLOAD)

    expect(open.mock.calls[0][0].props.alreadyExists).toBe(false)
  })
})

it('is restricted for a user without the privilege to update the account', () => {
  currentUserMock.logInUser()

  expect(mountEditAccount().isEditAccountRestricted).toBe(true)
})
