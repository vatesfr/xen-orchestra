import { useXoSshKeyDeleteJob } from '@/modules/account/jobs/xo-ssh-key-delete.job.ts'
import type { SshKey } from '@/modules/account/types/ssh-key.type.ts'
import { fetchPatch } from '@/shared/utils/fetch.util.ts'
import { createPrivilege } from '@/test/create-privilege.ts'
import { createUser, createUserWithSshKeys } from '@/test/create-user.ts'
import { t } from '@/test/i18n.ts'
import { expectJobRunning } from '@/test/job-running.ts'
import { currentUserMock } from '@/test/mock-xo-current-user.ts'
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

const firstKey: SshKey = { title: 'Laptop', key: 'ssh-rsa AAA' }
const secondKey: SshKey = { title: 'Desktop', key: 'ssh-rsa BBB' }
const thirdKey: SshKey = { title: 'Server', key: 'ssh-rsa CCC' }

const user = createUserWithSshKeys([firstKey, secondKey, thirdKey])

function mountDeleteJob(user: XoUser | undefined, sshKeys: SshKey[]) {
  return mountComposable(() => useXoSshKeyDeleteJob(user, sshKeys)).wrapper.vm
}

describe('run', () => {
  it('keeps the keys which are not deleted', async () => {
    await mountDeleteJob(user, [secondKey]).run()

    expect(patch).toHaveBeenCalledWith(`users/${user.id}`, { preferences: { sshKeys: [firstKey, thirdKey] } })
  })

  it('deletes several keys at once', async () => {
    await mountDeleteJob(user, [firstKey, thirdKey]).run()

    expect(patch).toHaveBeenCalledWith(`users/${user.id}`, { preferences: { sshKeys: [secondKey] } })
  })

  it('identifies a key by its public key, not by its title', async () => {
    await mountDeleteJob(user, [{ title: 'Renamed', key: firstKey.key }]).run()

    expect(patch).toHaveBeenCalledWith(`users/${user.id}`, { preferences: { sshKeys: [secondKey, thirdKey] } })
  })

  it('keeps the other preferences, except the OTP secret the API refuses', async () => {
    const filters = { VM: { running: 'power_state:running' } }
    const user = createUser({ preferences: { filters, otp: 'SECRET', sshKeys: [firstKey, secondKey] } })

    await mountDeleteJob(user, [firstKey]).run()

    expect(patch).toHaveBeenCalledWith(`users/${user.id}`, { preferences: { filters, sshKeys: [secondKey] } })
  })

  it('reloads the user once the request succeeded', async () => {
    patch.mockImplementation(async () => expect(userResourceMock.forceReload).not.toHaveBeenCalled())

    await mountDeleteJob(user, [firstKey]).run()

    expect(userResourceMock.forceReload).toHaveBeenCalledOnce()
  })

  it('propagates the error of the request, without reloading the user', async () => {
    const error = new Error('request failed')
    patch.mockRejectedValue(error)

    await expect(mountDeleteJob(user, [firstKey]).run()).rejects.toBe(error)
    expect(userResourceMock.forceReload).not.toHaveBeenCalled()
  })
})

describe('validate', () => {
  it('can run with keys', () => {
    const job = mountDeleteJob(user, [firstKey])

    expect(job.canRun).toBe(true)
    expect(job.errorMessage).toBeUndefined()
  })

  it('cannot run without user', () => {
    const job = mountDeleteJob(undefined, [firstKey])

    expect(job.canRun).toBe(false)
    expect(job.errorMessage).toBe(t('job:arg:user-required'))
  })

  it('cannot run without key', () => {
    const job = mountDeleteJob(user, [])

    expect(job.canRun).toBe(false)
    expect(job.errorMessage).toBe(t('job:ssh-key-delete:missing-ssh-key'))
  })

  it('cannot run while keys are being deleted', () => {
    patch.mockReturnValue(new Promise(() => {}))

    expectJobRunning(mountDeleteJob(user, [firstKey]), t('job:delete:in-progress'))
  })

  it('is restricted for a user without the privilege to update the preferences', () => {
    currentUserMock.logInUser()

    expect(mountDeleteJob(user, [firstKey]).isRestricted).toBe(true)
  })

  it('is not restricted for a user with the privilege to update the preferences', () => {
    currentUserMock.logInUser([createPrivilege({ resource: 'user', action: 'update:preferences' })])

    expect(mountDeleteJob(user, [firstKey]).isRestricted).toBe(false)
  })
})
