import { type EditXoUserPayload, useXoUserEditJob } from '@/modules/user/jobs/xo-user-edit.job.ts'
import { fetchPatch } from '@/shared/utils/fetch.util.ts'
import { createUser } from '@/test/create-user.ts'
import { t } from '@/test/i18n.ts'
import { expectJobRunning } from '@/test/job-running.ts'
import { mockXoUser, userResourceMock } from '@/test/mock-xo-user.ts'
import { mountComposable } from '@/test/mount-composable.ts'
import { mockedExport } from '@/test/spy-on-module.ts'
import type { XoUser } from '@vates/types'

const patch = mockedExport(fetchPatch)

mockXoUser()

beforeEach(() => {
  patch.mockResolvedValue(undefined)
  userResourceMock.reset()
})

const user = createUser()

function mountEditJob(user: XoUser | undefined, payload: EditXoUserPayload = { firstname: 'Jane' }) {
  return mountComposable(() => useXoUserEditJob(user, payload)).wrapper.vm
}

describe('run', () => {
  it('patches the user with the payload', async () => {
    await mountEditJob(user, { username: 'jane', name: 'jane@example.org' }).run()

    expect(patch).toHaveBeenCalledWith(`users/${user.id}`, { username: 'jane', name: 'jane@example.org' })
  })

  it('reloads the user once the request succeeded', async () => {
    patch.mockImplementation(async () => expect(userResourceMock.forceReload).not.toHaveBeenCalled())

    await mountEditJob(user).run()

    expect(userResourceMock.forceReload).toHaveBeenCalledOnce()
  })

  it('propagates the error of the request, without reloading the user', async () => {
    const error = new Error('request failed')
    patch.mockRejectedValue(error)

    await expect(mountEditJob(user).run()).rejects.toBe(error)
    expect(userResourceMock.forceReload).not.toHaveBeenCalled()
  })
})

describe('validate', () => {
  it('can run with a user', () => {
    const job = mountEditJob(user)

    expect(job.canRun).toBe(true)
    expect(job.errorMessage).toBeUndefined()
  })

  it('cannot run without user', () => {
    const job = mountEditJob(undefined)

    expect(job.canRun).toBe(false)
    expect(job.errorMessage).toBe(t('job:arg:user-required'))
  })

  it('cannot run while the user is being edited', () => {
    patch.mockReturnValue(new Promise(() => {}))

    expectJobRunning(mountEditJob(user), t('job:edit:in-progress'))
  })
})
