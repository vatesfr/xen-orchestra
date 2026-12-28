import { useVdfLifecycleJob, type VdfLifecycleChange } from '@/modules/vdf/jobs/vdf-lifecycle.job.ts'
import { ApiError } from '@/shared/error/api.error.ts'
import { fetchPost } from '@/shared/utils/fetch.util.ts'
import { t } from '@/test/i18n.ts'
import { mountComposable } from '@/test/mount-composable.ts'
import { mockedExport } from '@/test/spy-on-module.ts'

const post = mockedExport(fetchPost)
const disable = { action: 'disable', poolId: 'A', revision: 0, expectedDocId: 'abc' } satisfies VdfLifecycleChange
const restore = { action: 'restore', poolId: 'A', revision: 3, id: 'snapshot' } satisfies VdfLifecycleChange

it('sends only the confirmed document or archive id and the global revision', async () => {
  post.mockResolvedValue({ ok: true })
  await mountComposable(() => useVdfLifecycleJob(disable)).wrapper.vm.run()
  await mountComposable(() => useVdfLifecycleJob(restore)).wrapper.vm.run()
  expect(post.mock.calls).toEqual([
    ['plugins/vdf/pools/A/actions/disable', { expectedDocId: 'abc', revision: 0 }],
    ['plugins/vdf/pools/A/actions/restore', { id: 'snapshot', revision: 3 }],
  ])
})

it('rejects a missing document or archive before sending the request', async () => {
  expect(mountComposable(() => useVdfLifecycleJob({ ...disable, expectedDocId: '' })).wrapper.vm.canRun).toBe(false)
  expect(mountComposable(() => useVdfLifecycleJob({ ...restore, id: '' })).wrapper.vm.canRun).toBe(false)
  expect(post).not.toHaveBeenCalled()
})

it('reports a conflict, an agent refusal or a revoked admin grant without retrying', async () => {
  const job = mountComposable(() => useVdfLifecycleJob(restore)).wrapper.vm
  post.mockResolvedValueOnce({ ok: false, conflict: true, error: 'stale' })
  await expect(job.run()).rejects.toThrow(t('firewall:lifecycle:conflict'))
  post.mockResolvedValueOnce({ ok: false, error: 'restore rejected' })
  await expect(job.run()).rejects.toThrow('restore rejected')
  post.mockRejectedValueOnce(new ApiError('Forbidden', { status: 403 }))
  await expect(job.run()).rejects.toThrow(t('firewall:lifecycle:admin'))
  expect(post).toHaveBeenCalledTimes(3)
})
