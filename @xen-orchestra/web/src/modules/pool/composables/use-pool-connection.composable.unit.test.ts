import PoolConnectionDrawer from '@/modules/pool/components/drawer/PoolConnectionDrawer.vue'
import { usePoolConnection } from '@/modules/pool/composables/use-pool-connection.composable.ts'
import type { PoolConnectionPayload } from '@/modules/pool/form/use-pool-connection-form.ts'
import { useXoServerConnectJob } from '@/modules/server/jobs/xo-server-connect.job.ts'
import { useXoServerCreateJob } from '@/modules/server/jobs/xo-server-create.job.ts'
import { useXoServerForgetJob } from '@/modules/server/jobs/xo-server-forget.job.ts'
import { createJobStub, findJobArgs } from '@/test/create-job-result.ts'
import { createServer } from '@/test/create-server.ts'
import { itClosesDrawerOnCancel, itOpensDrawer } from '@/test/drawer-job.ts'
import { mockOverlay, overlayMock } from '@/test/mock-overlay.ts'
import { mountComposable } from '@/test/mount-composable.ts'
import { silenceConsoleError } from '@/test/silence-console-error.ts'
import { flushPromises } from '@vue/test-utils'

type OverlayOptions = {
  events: {
    onConfirm: (payload: PoolConnectionPayload) => unknown
  }
}

const createServerJob = createJobStub(useXoServerCreateJob)
const connectServerJob = createJobStub(useXoServerConnectJob)
const forgetServerJob = createJobStub(useXoServerForgetJob)

mockOverlay()

const SERVER = createServer()

const PAYLOAD: PoolConnectionPayload = {
  host: '192.168.1.10',
  username: 'root',
  password: 'secret',
  readOnly: false,
  allowUnauthorized: false,
}

beforeEach(() => {
  overlayMock.reset()
  createServerJob.reset()
  connectServerJob.reset()
  forgetServerJob.reset()
  createServerJob.run.mockResolvedValue([{ status: 'fulfilled', value: SERVER.id }])
  connectServerJob.run.mockResolvedValue([{ status: 'fulfilled', value: undefined }])
  forgetServerJob.run.mockResolvedValue([{ status: 'fulfilled', value: undefined }])
})

function mountPoolConnection() {
  return mountComposable(() => usePoolConnection()).wrapper.vm
}

function getOverlay() {
  return overlayMock.getOverlay<OverlayOptions>()
}

async function confirm() {
  getOverlay().events.onConfirm(PAYLOAD)
  await flushPromises()
}

describe('isConnectingPool', () => {
  it.each([
    ['created', createServerJob],
    ['connected', connectServerJob],
    ['forgotten', forgetServerJob],
  ])('is true while the server of the pool is being %s', (_, job) => {
    job.setState({ isRunning: true })

    expect(mountPoolConnection().isConnectingPool).toBe(true)
  })

  it('is false when no server job runs', () => {
    expect(mountPoolConnection().isConnectingPool).toBe(false)
  })
})

describe('openPoolConnectionDrawer', () => {
  itOpensDrawer('opens the pool connection drawer', {
    open: () => mountPoolConnection().openPoolConnectionDrawer(),
    drawer: PoolConnectionDrawer,
  })

  itClosesDrawerOnCancel(mountPoolConnection)
})

describe('onConfirm', () => {
  it('closes the drawer while the pool connects in the background', () => {
    mountPoolConnection()

    expect(getOverlay().events.onConfirm(PAYLOAD)).toBeUndefined()
  })

  it('creates the server of the pool then connects it', async () => {
    mountPoolConnection()

    await confirm()

    expect(findJobArgs(createServerJob)[0][0]).toEqual(PAYLOAD)
    expect(findJobArgs(connectServerJob)[0][0]).toBe(SERVER.id)
    expect(createServerJob.run.mock.invocationCallOrder[0]).toBeLessThan(
      connectServerJob.run.mock.invocationCallOrder[0]
    )
    expect(forgetServerJob.run).not.toHaveBeenCalled()
  })

  it('forgets the server and logs the failure when its connection failed', async () => {
    const consoleError = silenceConsoleError()
    const error = new Error('Authentication failed')
    connectServerJob.run.mockResolvedValue([{ status: 'rejected', reason: error }])
    mountPoolConnection()

    await confirm()

    expect(forgetServerJob.run).toHaveBeenCalledOnce()
    expect(findJobArgs(forgetServerJob)[0][0]).toBe(SERVER.id)
    expect(consoleError).toHaveBeenCalledWith(`Failed to connect the pool ${PAYLOAD.host}`, error)
  })

  it('has no server to connect nor forget when its creation failed', async () => {
    silenceConsoleError()
    createServerJob.run.mockResolvedValue([{ status: 'rejected', reason: new Error('Server already exists') }])
    mountPoolConnection()

    await confirm()

    expect(connectServerJob.run).not.toHaveBeenCalled()
    expect(forgetServerJob.run).not.toHaveBeenCalled()
  })

  it('does not forget the server of a previous connection when the creation failed', async () => {
    silenceConsoleError()
    connectServerJob.run.mockResolvedValue([{ status: 'rejected', reason: new Error('Authentication failed') }])
    mountPoolConnection()
    await confirm()
    forgetServerJob.run.mockClear()
    createServerJob.run.mockResolvedValue([{ status: 'rejected', reason: new Error('Server already exists') }])

    await confirm()

    expect(forgetServerJob.run).not.toHaveBeenCalled()
  })

  it('logs the failure to forget the server', async () => {
    const consoleError = silenceConsoleError()
    const error = new Error('Server not found')
    connectServerJob.run.mockResolvedValue([{ status: 'rejected', reason: new Error('Authentication failed') }])
    forgetServerJob.run.mockResolvedValue([{ status: 'rejected', reason: error }])
    mountPoolConnection()

    await confirm()

    expect(consoleError).toHaveBeenCalledWith(`Failed to forget the server ${SERVER.id}`, error)
  })
})
