import { useXoServerRestart } from '@/modules/appliance/composables/use-xo-server-restart.composable.ts'
import { useXoaRestartXoServerJob } from '@/modules/appliance/jobs/xoa-restart-xo-server.job.ts'
import { createJobStub } from '@/test/create-job-result.ts'
import { mockOverlay, overlayMock } from '@/test/mock-overlay.ts'
import { mountComposable } from '@/test/mount-composable.ts'
import { useSseStore } from '@core/packages/remote-resource/sse.store.ts'

type RestartJobOptions = { detached: true; onSuccess: () => void }

type XoServerRestartModalOverlay = {
  events: { onConfirm: () => unknown; onCancel: true }
}

const restartJob = createJobStub(useXoaRestartXoServerJob)

mockOverlay()

beforeEach(() => {
  restartJob.reset()
  overlayMock.reset()
})

function mountXoServerRestart() {
  return mountComposable(() => useXoServerRestart()).wrapper.vm
}

function getModal() {
  return overlayMock.getOverlay<XoServerRestartModalOverlay>()
}

describe('openXoServerRestartModal', () => {
  it('opens the modal without restarting xo-server', () => {
    mountXoServerRestart().openXoServerRestartModal()

    expect(getModal().open).toHaveBeenCalledOnce()
    expect(restartJob.run).not.toHaveBeenCalled()
  })
})

describe('modal', () => {
  it('restarts xo-server in the background once confirmed', () => {
    mountXoServerRestart()

    getModal().events.onConfirm()

    expect(restartJob.run).toHaveBeenCalledWith({ detached: true, onSuccess: expect.any(Function) })
  })

  it('shows the reload banner once xo-server is back', () => {
    restartJob.run.mockImplementation(({ onSuccess }: RestartJobOptions) => onSuccess())
    mountXoServerRestart()

    getModal().events.onConfirm()

    expect(useSseStore().hasErrorSse).toBe(true)
  })

  it('does not show the reload banner while xo-server is restarting', () => {
    mountXoServerRestart()

    getModal().events.onConfirm()

    expect(useSseStore().hasErrorSse).toBe(false)
  })

  it('closes the modal when it is cancelled', () => {
    mountXoServerRestart()

    expect(getModal().events.onCancel).toBe(true)
  })
})

describe('isRestartingXoServer', () => {
  it('is false when xo-server is not restarting', () => {
    expect(mountXoServerRestart().isRestartingXoServer).toBe(false)
  })

  it('is true while xo-server is restarting', () => {
    restartJob.setState({ isRunning: true })

    expect(mountXoServerRestart().isRestartingXoServer).toBe(true)
  })
})
