import { inspectVlan, prepareVlan } from '@/modules/vdf/jobs/vdf-vlan.job.ts'
import { fetchGet, fetchPost } from '@/shared/utils/fetch.util.ts'
import { mockedExport } from '@/test/spy-on-module.ts'

const get = mockedExport(fetchGet)
const post = mockedExport(fetchPost)
const host = {
  id: 'a',
  name: 'A',
  state: 'idle',
  vlan: 743,
  digest: 'a'.repeat(64),
  shared: true,
  guests: 2,
  busy: false,
}
const report = { poolId: 'p', networkId: 'n', hosts: [host], consistent: true, canStage: true, canRemove: false }
it('requires a current consistent snapshot and forwards the checked host list', async () => {
  get.mockResolvedValue(report)
  const result = await inspectVlan('p', 'n')
  expect(post).not.toHaveBeenCalled()
  expect(() => prepareVlan(result, 'unstage')).toThrow()
  post.mockResolvedValue({ recheck: true })
  await prepareVlan(result, 'stage-shared')
  expect(post).toHaveBeenCalledWith('plugins/vdf/pools/p/networks/n/data_admission', {
    operation: 'stage-shared',
    digest: host.digest,
    members: '[["a","idle"]]',
  })
})
it('refuses partial, conflicting or busy staging reports', async () => {
  for (const bad of [
    { hosts: [] },
    { hosts: [host, host] },
    { hosts: [{ ...host, busy: true }] },
    { networkId: 'other' },
    { consistent: false },
    { hosts: [{ ...host, state: 'unavailable' }] },
  ]) {
    get.mockResolvedValue({ ...report, ...bad })
    await expect(inspectVlan('p', 'n')).rejects.toThrow()
  }
})
