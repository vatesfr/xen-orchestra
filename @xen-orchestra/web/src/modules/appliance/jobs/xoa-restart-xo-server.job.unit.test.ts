import { useXoaRestartXoServerJob } from '@/modules/appliance/jobs/xoa-restart-xo-server.job.ts'
import { fetchGet, fetchPost } from '@/shared/utils/fetch.util.ts'
import { t } from '@/test/i18n.ts'
import { itCanRun, itRejectsWithRequestError } from '@/test/job-cases.ts'
import { expectJobRunning } from '@/test/job-running.ts'
import { mountComposable } from '@/test/mount-composable.ts'
import { mockedExport } from '@/test/spy-on-module.ts'

const post = mockedExport(fetchPost)

const get = mockedExport(fetchGet)

beforeEach(() => {
  post.mockResolvedValue(undefined)
})

function mountRestartJob() {
  return mountComposable(() => useXoaRestartXoServerJob()).wrapper.vm
}

describe('run', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('runs until xo-server is back from its restart', async () => {
    // xo-server still answers the first ping, before it stops
    get.mockResolvedValueOnce(undefined)
    get.mockRejectedValueOnce(new Error('stopped'))
    get.mockResolvedValue(undefined)

    const promise = mountRestartJob().run()
    await vi.runAllTimersAsync()
    await promise

    expect(post).toHaveBeenCalledWith('plugins/xoa/actions/restart_xo_server')
    expect(get).toHaveBeenCalledTimes(3)
    expect(get).toHaveBeenCalledWith('ping')
  })

  it('fails when xo-server does not stop within two minutes', async () => {
    get.mockResolvedValue(undefined)
    const start = Date.now()

    const promise = mountRestartJob().run()
    const assertion = expect(promise).rejects.toThrow('xo-server did not stop')
    await vi.runAllTimersAsync()
    await assertion

    expect(Date.now() - start).toBe(120_000)
  })

  it('fails when xo-server does not come back within two minutes', async () => {
    get.mockRejectedValue(new Error('stopped'))
    const start = Date.now()

    const promise = mountRestartJob().run()
    const assertion = expect(promise).rejects.toThrow('xo-server did not come back')
    await vi.runAllTimersAsync()
    await assertion

    expect(Date.now() - start).toBe(120_000)
  })

  itRejectsWithRequestError('propagates the error of the request', {
    request: post,
    errorMessage: 'restart failed',
    run: () => mountRestartJob().run(),
  })
})

describe('validate', () => {
  itCanRun([{ name: 'can run when no restart is running', mountJob: () => mountRestartJob() }])

  it('cannot run while xo-server is restarting', () => {
    post.mockReturnValue(new Promise(() => {}))
    const job = mountRestartJob()

    expectJobRunning(job, t('job:xoa-restart-xo-server:in-progress'))
  })
})
