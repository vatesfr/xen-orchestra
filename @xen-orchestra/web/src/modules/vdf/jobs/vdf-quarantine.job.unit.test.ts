import { type QuarantineTarget, useVdfQuarantineJob } from '@/modules/vdf/jobs/vdf-quarantine.job.ts'
import type { useVdfInfo } from '@/modules/vdf/remote-resources/use-vdf-info.ts'
import type { FrontXoVm } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import { ApiError } from '@/shared/error/api.error.ts'
import { fetchDelete, fetchPost, fetchPut } from '@/shared/utils/fetch.util.ts'
import { OTHER_POOL_ID } from '@/test/create-pool.ts'
import { createPrivilege } from '@/test/create-privilege.ts'
import { createVm } from '@/test/create-vm.ts'
import { t } from '@/test/i18n.ts'
import { currentUserMock } from '@/test/mock-xo-current-user.ts'
import { mockXoVmCollection, vmCollectionMock } from '@/test/mock-xo-vm-collection.ts'
import { mountComposable } from '@/test/mount-composable.ts'
import { mockedExport, mockModule } from '@/test/spy-on-module.ts'
import { ref } from 'vue'

mockXoVmCollection()

const post = mockedExport(fetchPost)
const put = mockedExport(fetchPut)
const remove = mockedExport(fetchDelete)
const quarantineMode = ref<QuarantineTarget['mode']>()

mockModule(import('@/modules/vdf/remote-resources/use-vdf-info.ts'), () => ({
  useVdfInfo: (() => ({ quarantineMode })) as unknown as typeof useVdfInfo,
}))

const target = (vm = createVm()): QuarantineTarget => ({ vm, poolId: vm.$pool, mode: quarantineMode.value! })

beforeEach(() => {
  vmCollectionMock.reset()
  quarantineMode.value = 'dedicated'
  currentUserMock.logInUser()
  post.mockResolvedValue({ changed: true })
  put.mockResolvedValue(undefined)
  remove.mockResolvedValue(undefined)
})

it.each([true, false])('sets quarantine to %s without generic tag privileges', async quarantined => {
  const request = target()
  const job = mountComposable(() => useVdfQuarantineJob(request, quarantined)).wrapper.vm
  expect(job.canRun).toBe(true)
  await job.run()
  expect(post.mock.calls).toEqual([
    ['plugins/vdf/pools/pool-789/actions/set_quarantine', { vm: request.vm.id, quarantined }],
  ])
  expect(put).not.toHaveBeenCalled()
  expect(remove).not.toHaveBeenCalled()
})

it('preserves partial success and never retries a refused action through tags', async () => {
  currentUserMock.setAdmin(true)
  const other = target(createVm({ id: 'vm-2' as FrontXoVm['id'], name_label: 'db', $pool: OTHER_POOL_ID }))
  const job = mountComposable(() => useVdfQuarantineJob([target(), other], true)).wrapper.vm
  post
    .mockResolvedValueOnce({ changed: true })
    .mockRejectedValueOnce(new ApiError('Forbidden', { status: 403, cause: { error: 'out of scope' } }))

  await expect(job.run()).rejects.toThrow(
    t('firewall:vm:quarantine:error', { vm: 'db', pool: OTHER_POOL_ID, error: 'out of scope' })
  )
  expect(post.mock.calls.map(([url]) => url)).toEqual([
    'plugins/vdf/pools/pool-789/actions/set_quarantine',
    'plugins/vdf/pools/pool-2/actions/set_quarantine',
  ])
  expect(put).not.toHaveBeenCalled()

  post.mockResolvedValue({ changed: false })
  await job.run()
  expect(post).toHaveBeenCalledTimes(4)
})

it('checks update:tags on the legacy route, even for a mixed selection', async () => {
  quarantineMode.value = 'tags'
  const first = target()
  const second = target(createVm({ id: 'vm-2' as FrontXoVm['id'], name_label: 'db' }))
  vmCollectionMock.vms.value = [first.vm, second.vm]
  const job = mountComposable(() => useVdfQuarantineJob([first, second], false)).wrapper.vm
  expect(job.isRestricted).toBe(true)

  currentUserMock.logInUser([createPrivilege({ resource: 'vm', action: 'update:tags', selector: 'id:vm-123' })])
  await expect(job.run()).rejects.toThrow('db')
  expect(remove.mock.calls).toEqual([['vms/vm-123/tags/vdf%3Aquarantine']])
  expect(post).not.toHaveBeenCalled()
})

it('refuses a move, unload or plugin downgrade during confirmation', async () => {
  currentUserMock.setAdmin(true)
  const request = target()
  const job = mountComposable(() => useVdfQuarantineJob(request, true)).wrapper.vm
  request.vm.$pool = OTHER_POOL_ID
  await expect(job.run()).rejects.toThrow(t('firewall:vm:quarantine:moved'))
  request.vm.$pool = request.poolId as FrontXoVm['$pool']
  quarantineMode.value = undefined
  await expect(job.run()).rejects.toThrow(t('firewall:gate:disabled'))
  quarantineMode.value = 'tags'
  await expect(job.run()).rejects.toThrow(t('firewall:gate:disabled'))
  expect(post).not.toHaveBeenCalled()
  expect(put).not.toHaveBeenCalled()
})

it('checks the current collection if an inventory event replaced the VM before a legacy write', async () => {
  quarantineMode.value = 'tags'
  currentUserMock.setAdmin(true)
  const request = target()
  vmCollectionMock.vms.value = [request.vm]
  const job = mountComposable(() => useVdfQuarantineJob(request, true)).wrapper.vm
  expect(job.canRun).toBe(true)
  vmCollectionMock.vms.value = [{ ...request.vm, $pool: OTHER_POOL_ID }]
  await expect(job.run()).rejects.toThrow(t('firewall:vm:quarantine:moved'))
  expect(put).not.toHaveBeenCalled()
  vmCollectionMock.vms.value = [request.vm]
  await job.run()
  expect(put.mock.calls).toEqual([['vms/vm-123/tags/vdf%3Aquarantine']])
})
