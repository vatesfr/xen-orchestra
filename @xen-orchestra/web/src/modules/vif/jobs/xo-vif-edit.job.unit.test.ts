import type { FrontXoNetwork } from '@/modules/network/remote-resources/use-xo-network-collection.ts'
import { type EditVifPayload, useXoVifEditJob } from '@/modules/vif/jobs/xo-vif-edit.job.ts'
import type { FrontXoVif } from '@/modules/vif/remote-resources/use-xo-vif-collection.ts'
import { fetchPatch, fetchPost } from '@/shared/utils/fetch.util.ts'
import { createNetwork } from '@/test/create-network.ts'
import { createPrivilege } from '@/test/create-privilege.ts'
import { createVif } from '@/test/create-vif.ts'
import { t } from '@/test/i18n.ts'
import { itCannotRun, itCanRun, itRejectsWithRequestError } from '@/test/job-cases.ts'
import { expectJobRunning } from '@/test/job-running.ts'
import { mockXoCollections, xoCollectionsMock } from '@/test/mock-xo-collections.ts'
import { currentUserMock } from '@/test/mock-xo-current-user.ts'
import { answerPostsWithTask, mockXoTaskUtils, taskUtilsMock } from '@/test/mock-xo-task-utils.ts'
import { mountComposable } from '@/test/mount-composable.ts'
import { mockedExport } from '@/test/spy-on-module.ts'
import type { IpAddress } from '@core/utils/ip-address.utils.ts'

mockXoCollections('network')

mockXoTaskUtils()

const patch = mockedExport(fetchPatch)
const post = mockedExport(fetchPost)

const NETWORK = createNetwork()

const OTHER_NETWORK = createNetwork({ id: 'network-456' as FrontXoNetwork['id'] })

const NEW_MAC = '00:16:3e:aa:bb:cc'

const vif = createVif({ $network: NETWORK.id, MAC: '00:16:3e:11:22:33' })

const lockedVif = createVif({ ...vif, allowedIpv4Addresses: ['10.0.0.1'], lockingMode: 'locked' })

const limitedVif = createVif({ ...vif, rateLimit: 100 })

beforeEach(() => {
  xoCollectionsMock.reset()
  taskUtilsMock.reset()

  xoCollectionsMock.networks.value = [NETWORK, OTHER_NETWORK]
  patch.mockResolvedValue(undefined)
  answerPostsWithTask(post)
  taskUtilsMock.monitorTask.mockResolvedValue({ id: 'new-vif' })
})

// What the form sends for `vif` when nothing is changed, with the changes of `overrides`
function createPayload(overrides: Partial<EditVifPayload> = {}): EditVifPayload {
  return { networkId: vif.$network, MAC: vif.MAC, other_config: { 'ethtool-tx': 'true' }, ...overrides }
}

function mountEditJob(targetVif: FrontXoVif | undefined, payload: EditVifPayload | undefined) {
  return mountComposable(() => useXoVifEditJob(targetVif, payload)).wrapper.vm
}

describe('update request', () => {
  it('sends nothing when nothing changed', async () => {
    await mountEditJob(vif, createPayload()).run()

    expect(post).not.toHaveBeenCalled()
    expect(patch).not.toHaveBeenCalled()
  })

  it.each([
    {
      name: 'the allowed IPs with the network, even when they did not change',
      target: vif,
      changes: { networkId: OTHER_NETWORK.id },
      body: { networkId: OTHER_NETWORK.id, allowedIpv4Addresses: [], allowedIpv6Addresses: [] },
    },
    {
      name: 'only the IP version that changed',
      target: vif,
      changes: { ipv6_allowed: ['fe80::1' as IpAddress] },
      body: { allowedIpv6Addresses: ['fe80::1'] },
    },
    {
      name: 'the default locking mode when the last allowed IP of a locked VIF is removed',
      target: lockedVif,
      changes: {},
      body: { allowedIpv4Addresses: [], lockingMode: 'network_default' },
    },
    {
      name: 'the rate limit as a number',
      target: vif,
      changes: { qos_algorithm_type: 'ratelimit', qos_algorithm_params: { kbps: '200' } },
      body: { rateLimit: 200 },
    },
    {
      name: 'a null rate limit when it is removed',
      target: limitedVif,
      changes: {},
      body: { rateLimit: null },
    },
    {
      name: 'the TX checksumming',
      target: vif,
      changes: { other_config: { 'ethtool-tx': 'false' } },
      body: { txChecksumming: false },
    },
  ])('sends $name', async ({ target, changes, body }) => {
    await mountEditJob(target, createPayload(changes)).run()

    expect(patch.mock.calls).toEqual([[`vifs/${target.id}`, body]])
  })

  it('does not send allowed IPs that are only in another order', async () => {
    const target = createVif({ ...vif, allowedIpv4Addresses: ['10.0.0.1', '10.0.0.2'] })

    await mountEditJob(target, createPayload({ ipv4_allowed: ['10.0.0.2', '10.0.0.1'] as IpAddress[] })).run()

    expect(patch).not.toHaveBeenCalled()
  })
})

describe('MAC address change', () => {
  it('changes the MAC address, then updates the recreated VIF', async () => {
    await mountEditJob(vif, createPayload({ MAC: NEW_MAC, other_config: { 'ethtool-tx': 'false' } })).run()

    const url = `vifs/${vif.id}/actions/change_mac`

    expect(post.mock.calls).toEqual([[url, { MAC: NEW_MAC }]])
    expect(taskUtilsMock.monitorTask.mock.calls).toEqual([[`task-of-${url}`]])
    expect(patch.mock.calls).toEqual([['vifs/new-vif', { txChecksumming: false }]])
  })

  it('sends no update when only the MAC address changed', async () => {
    await mountEditJob(vif, createPayload({ MAC: NEW_MAC })).run()

    expect(post).toHaveBeenCalledOnce()
    expect(patch).not.toHaveBeenCalled()
  })

  it('ignores the case and the separators of the same MAC address', async () => {
    await mountEditJob(vif, createPayload({ MAC: '00-16-3E-11-22-33' })).run()

    expect(post).not.toHaveBeenCalled()
  })
})

describe('failure', () => {
  itRejectsWithRequestError('rejects when the update fails', {
    request: patch,
    errorMessage: 'Update failed',
    run: () => mountEditJob(limitedVif, createPayload()).run(),
  })

  itRejectsWithRequestError('does not update the VIF when its MAC address change fails', {
    request: taskUtilsMock.monitorTask,
    errorMessage: 'MAC change failed',
    run: () => mountEditJob(limitedVif, createPayload({ MAC: NEW_MAC })).run(),
    expectAfter: () => expect(patch).not.toHaveBeenCalled(),
  })
})

describe('validate', () => {
  itCanRun([
    { name: 'can run with changes', mountJob: () => mountEditJob(vif, createPayload({ MAC: NEW_MAC })) },
    { name: 'can run before the changes are confirmed', mountJob: () => mountEditJob(vif, undefined) },
    {
      name: 'can run for a user allowed to update the changed field only',
      mountJob: () => {
        currentUserMock.logInUser([createPrivilege({ resource: 'vif', action: 'update:rateLimit' })])

        return mountEditJob(limitedVif, createPayload())
      },
    },
    {
      name: 'can change the network for a user allowed to use the new one',
      mountJob: () => {
        currentUserMock.logInUser([
          createPrivilege({ resource: 'vif', action: 'update' }),
          createPrivilege({ resource: 'network', action: 'allow-vif', selector: `id:${OTHER_NETWORK.id}` }),
        ])

        return mountEditJob(vif, createPayload({ networkId: OTHER_NETWORK.id }))
      },
    },
  ])

  itCannotRun([
    {
      name: 'cannot run without a VIF',
      mountJob: () => mountEditJob(undefined, createPayload()),
      errorMessage: t('job:arg:missing-payload'),
    },
    {
      name: 'cannot run for a user not allowed to update the changed field',
      mountJob: () => {
        currentUserMock.logInUser([createPrivilege({ resource: 'vif', action: 'update:txChecksumming' })])

        return mountEditJob(limitedVif, createPayload())
      },
      errorMessage: t('permission-required'),
    },
    {
      name: 'cannot change the network for a user not allowed to use the new one',
      mountJob: () => {
        currentUserMock.logInUser([createPrivilege({ resource: 'vif', action: 'update' })])

        return mountEditJob(vif, createPayload({ networkId: OTHER_NETWORK.id }))
      },
      errorMessage: t('permission-required'),
    },
    {
      name: 'cannot change the MAC address for a user not allowed to use the current network',
      mountJob: () => {
        currentUserMock.logInUser([createPrivilege({ resource: 'vif', action: 'change-mac' })])

        return mountEditJob(vif, createPayload({ MAC: NEW_MAC }))
      },
      errorMessage: t('permission-required'),
    },
  ])

  it('cannot run while the VIF is being edited', () => {
    patch.mockReturnValue(new Promise(() => {}))

    expectJobRunning(mountEditJob(limitedVif, createPayload()), t('job:edit:in-progress'))
  })
})
