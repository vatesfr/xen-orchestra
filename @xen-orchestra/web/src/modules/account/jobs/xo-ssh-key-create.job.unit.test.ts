import { useXoSshKeyCreateJob } from '@/modules/account/jobs/xo-ssh-key-create.job.ts'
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

const existingKey: SshKey = { title: 'Laptop', key: 'ssh-rsa AAA' }
const newKey: SshKey = { title: 'Desktop', key: 'ssh-rsa BBB' }

function mountCreateJob(user: XoUser | undefined, sshKey: SshKey | undefined = newKey) {
  return mountComposable(() => useXoSshKeyCreateJob(user, sshKey)).wrapper.vm
}

describe('run', () => {
  it('adds the key after the existing ones', async () => {
    const user = createUserWithSshKeys([existingKey])

    await mountCreateJob(user).run()

    expect(patch).toHaveBeenCalledWith(`users/${user.id}`, { preferences: { sshKeys: [existingKey, newKey] } })
  })

  it('adds the key to a user without SSH keys', async () => {
    const user = createUser()

    await mountCreateJob(user).run()

    expect(patch).toHaveBeenCalledWith(`users/${user.id}`, { preferences: { sshKeys: [newKey] } })
  })

  it('keeps the other preferences, except the OTP secret the API refuses', async () => {
    const filters = { VM: { running: 'power_state:running' } }
    const user = createUser({ preferences: { filters, otp: 'SECRET', sshKeys: [existingKey] } })

    await mountCreateJob(user).run()

    expect(patch).toHaveBeenCalledWith(`users/${user.id}`, { preferences: { filters, sshKeys: [existingKey, newKey] } })
  })

  it('reloads the user once the request succeeded', async () => {
    patch.mockImplementation(async () => expect(userResourceMock.forceReload).not.toHaveBeenCalled())

    await mountCreateJob(createUser()).run()

    expect(userResourceMock.forceReload).toHaveBeenCalledOnce()
  })

  it('propagates the error of the request, without reloading the user', async () => {
    const error = new Error('request failed')
    patch.mockRejectedValue(error)

    await expect(mountCreateJob(createUser()).run()).rejects.toBe(error)
    expect(userResourceMock.forceReload).not.toHaveBeenCalled()
  })
})

describe('validate', () => {
  it('can run with a new key', () => {
    const job = mountCreateJob(createUserWithSshKeys([existingKey]))

    expect(job.canRun).toBe(true)
    expect(job.errorMessage).toBeUndefined()
  })

  it('can run without key, the form being validated before', () => {
    expect(mountCreateJob(createUser(), undefined).canRun).toBe(true)
  })

  it('cannot run without user', () => {
    const job = mountCreateJob(undefined)

    expect(job.canRun).toBe(false)
    expect(job.errorMessage).toBe(t('job:arg:user-required'))
  })

  it('cannot run with an empty key', () => {
    const job = mountCreateJob(createUser(), { title: 'Empty', key: '' })

    expect(job.canRun).toBe(false)
    expect(job.errorMessage).toBe(t('job:ssh-key-create:key-required'))
  })

  it('cannot run with a key the user already has', () => {
    const job = mountCreateJob(createUserWithSshKeys([existingKey]), { title: 'Other title', key: existingKey.key })

    expect(job.canRun).toBe(false)
    expect(job.errorMessage).toBe(t('job:ssh-key-create:key-already-exists'))
  })

  it('cannot run while a key is being added', () => {
    patch.mockReturnValue(new Promise(() => {}))

    expectJobRunning(mountCreateJob(createUser()), t('job:create:in-progress'))
  })

  it('is restricted for a user without the privilege to update the preferences', () => {
    currentUserMock.logInUser()

    expect(mountCreateJob(createUser()).isRestricted).toBe(true)
  })

  it('is not restricted for a user with the privilege to update the preferences', () => {
    currentUserMock.logInUser([createPrivilege({ resource: 'user', action: 'update:preferences' })])

    expect(mountCreateJob(createUser()).isRestricted).toBe(false)
  })
})
