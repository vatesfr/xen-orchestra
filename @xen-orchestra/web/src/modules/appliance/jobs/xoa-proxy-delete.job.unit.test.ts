import { useXoaProxyDeleteJob } from '@/modules/appliance/jobs/xoa-proxy-delete.job.ts'
import { fetchDelete } from '@/shared/utils/fetch.util.ts'
import { t } from '@/test/i18n.ts'
import { itCanRun, itRejectsWithRequestError } from '@/test/job-cases.ts'
import { expectJobRunning } from '@/test/job-running.ts'
import { mountComposable } from '@/test/mount-composable.ts'
import { mockedExport } from '@/test/spy-on-module.ts'

const del = mockedExport(fetchDelete)

beforeEach(() => {
  del.mockResolvedValue(undefined)
})

function mountDeleteJob() {
  return mountComposable(() => useXoaProxyDeleteJob()).wrapper.vm
}

describe('run', () => {
  it('deletes the proxy of the appliance', async () => {
    await mountDeleteJob().run()

    expect(del).toHaveBeenCalledWith('plugins/xoa/proxy')
  })

  itRejectsWithRequestError('propagates the error of the request', {
    request: del,
    errorMessage: 'proxy not deleted',
    run: () => mountDeleteJob().run(),
  })
})

describe('validate', () => {
  itCanRun([{ name: 'can run when no deletion is running', mountJob: () => mountDeleteJob() }])

  it('cannot run while the proxy is being deleted', () => {
    del.mockReturnValue(new Promise(() => {}))
    const job = mountDeleteJob()

    expectJobRunning(job, t('job:delete:in-progress'))
  })
})
