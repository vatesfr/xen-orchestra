import type { FrontXoNetwork } from '@/modules/network/remote-resources/use-xo-network-collection.ts'
import { useVdfNetworkTagJob } from '@/modules/vdf/jobs/vdf-network-tag.job.ts'
import { useVdfVmTagJob } from '@/modules/vdf/jobs/vdf-vm-tag.job.ts'
import type { FrontXoVm } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import { fetchDelete, fetchPut } from '@/shared/utils/fetch.util.ts'
import { createNetwork } from '@/test/create-network.ts'
import { createPrivilege } from '@/test/create-privilege.ts'
import { createVm } from '@/test/create-vm.ts'
import { t } from '@/test/i18n.ts'
import { currentUserMock } from '@/test/mock-xo-current-user.ts'
import { mountComposable } from '@/test/mount-composable.ts'
import { mockedExport } from '@/test/spy-on-module.ts'

const put = mockedExport(fetchPut)
const remove = mockedExport(fetchDelete)

beforeEach(() => {
  put.mockResolvedValue(undefined)
  remove.mockResolvedValue(undefined)
})

describe('firewall tag changes', () => {
  it('requires update:tags on the VM even for a user with all firewall rights', () => {
    currentUserMock.logInUser([createPrivilege({ resource: 'firewall', action: '*' })])

    const job = mountComposable(() => useVdfVmTagJob(createVm(), 'vdf:quarantine', true)).wrapper.vm

    expect(job.isRestricted).toBe(true)
    expect(job.canRun).toBe(false)
  })

  it('requires update:tags on the network independently of VM tag editing', () => {
    currentUserMock.logInUser([createPrivilege({ resource: 'vm', action: 'update:tags' })])

    const job = mountComposable(() => useVdfNetworkTagJob(createNetwork(), 'vdf:unprotected', true)).wrapper.vm

    expect(job.isRestricted).toBe(true)
    expect(job.canRun).toBe(false)
  })

  it('applies the allowed VM changes and names the VM without tag permissions', async () => {
    currentUserMock.logInUser([createPrivilege({ resource: 'vm', action: 'update:tags', selector: 'id:vm-1' })])
    const vms = [
      createVm({ id: 'vm-1' as FrontXoVm['id'], tags: [] }),
      createVm({ id: 'vm-2' as FrontXoVm['id'], name_label: 'web-2', tags: [] }),
    ]
    const job = mountComposable(() => useVdfVmTagJob(vms, 'vdf:web', true)).wrapper.vm

    expect(job.canRun).toBe(true)
    await expect(job.run()).rejects.toThrow(
      t('firewall:tags:vm-error', { vm: 'web-2', error: t('permission-required') })
    )
    expect(put.mock.calls).toEqual([['vms/vm-1/tags/vdf%3Aweb']])
  })

  it('removes network tags independently and skips networks already in the requested state', async () => {
    currentUserMock.logInUser([createPrivilege({ resource: 'network', action: 'update:tags', selector: 'id:net-1' })])
    const networks = [
      createNetwork({ id: 'net-1' as FrontXoNetwork['id'], tags: ['vdf:net=app'] }),
      createNetwork({ id: 'net-2' as FrontXoNetwork['id'], name_label: 'db', tags: ['vdf:net=app'] }),
      createNetwork({ id: 'net-3' as FrontXoNetwork['id'], name_label: 'unchanged', tags: [] }),
    ]
    const job = mountComposable(() => useVdfNetworkTagJob(networks, 'vdf:net=app', false)).wrapper.vm

    expect(job.canRun).toBe(true)
    await expect(job.run()).rejects.toEqual(
      new Error(t('firewall:tags:network-error', { network: 'db', error: t('permission-required') }))
    )
    expect(remove.mock.calls).toEqual([['networks/net-1/tags/vdf%3Anet%3Dapp']])
  })

  it('reports server refusals even when the object privilege is granted', async () => {
    currentUserMock.logInUser([createPrivilege({ resource: 'vm', action: 'update:tags' })])
    put.mockRejectedValueOnce(new Error('Missing membership right'))
    const vm = createVm({ tags: [] })
    const job = mountComposable(() => useVdfVmTagJob(vm, 'vdf:web', true)).wrapper.vm

    await expect(job.run()).rejects.toThrow('Missing membership right')
  })
})
