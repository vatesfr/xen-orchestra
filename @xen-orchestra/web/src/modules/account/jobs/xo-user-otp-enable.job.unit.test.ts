import { type EnableXoUserOtpPayload, useXoUserOtpEnableJob } from '@/modules/account/jobs/xo-user-otp-enable.job.ts'
import { fetchPost } from '@/shared/utils/fetch.util.ts'
import { t } from '@/test/i18n.ts'
import { expectJobRunning } from '@/test/job-running.ts'
import { currentUserMock } from '@/test/mock-xo-current-user.ts'
import { mockXoUser, userResourceMock } from '@/test/mock-xo-user.ts'
import { mountComposable } from '@/test/mount-composable.ts'
import { mockedExport } from '@/test/spy-on-module.ts'

const PAYLOAD: EnableXoUserOtpPayload = { secret: 'SECRET', otp: '123456' }

const post = mockedExport(fetchPost)

mockXoUser()

beforeEach(() => {
  post.mockResolvedValue(undefined)
  userResourceMock.reset()
})

function mountEnableJob(payload?: EnableXoUserOtpPayload) {
  return mountComposable(() => useXoUserOtpEnableJob(payload)).wrapper.vm
}

describe('run', () => {
  it('sends the payload and waits for the answer', async () => {
    await mountEnableJob(PAYLOAD).run()

    expect(post).toHaveBeenCalledWith('users/me/actions/enable_otp?sync=true', PAYLOAD)
  })

  it('reloads the user once the request succeeded', async () => {
    post.mockImplementation(async () => expect(userResourceMock.forceReload).not.toHaveBeenCalled())

    await mountEnableJob(PAYLOAD).run()

    expect(userResourceMock.forceReload).toHaveBeenCalledOnce()
  })

  it('propagates the error of the request, without reloading the user', async () => {
    const error = new Error('wrong code')
    post.mockRejectedValue(error)

    await expect(mountEnableJob(PAYLOAD).run()).rejects.toBe(error)
    expect(userResourceMock.forceReload).not.toHaveBeenCalled()
  })
})

describe('validate', () => {
  it('can run without payload, the form being validated before', () => {
    expect(mountEnableJob().canRun).toBe(true)
  })

  it('is not restricted for a user without privilege, who manages their own OTP', () => {
    currentUserMock.logInUser()

    expect(mountEnableJob().isRestricted).toBe(false)
  })

  it('cannot run while the OTP is being enabled', () => {
    post.mockReturnValue(new Promise(() => {}))

    expectJobRunning(mountEnableJob(PAYLOAD), t('job:enable:in-progress'))
  })
})
