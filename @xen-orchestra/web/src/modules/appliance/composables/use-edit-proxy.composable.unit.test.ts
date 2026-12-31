import { useEditProxy } from '@/modules/appliance/composables/use-edit-proxy.composable.ts'
import { useXoaProxySetJob } from '@/modules/appliance/jobs/xoa-proxy-set.job.ts'
import { useXoaPackages } from '@/modules/appliance/remote-resources/use-xoa-packages.ts'
import { useXoaProxy } from '@/modules/appliance/remote-resources/use-xoa-proxy.ts'
import type { XoaProxy, XoaProxyPayload } from '@/modules/appliance/types/xoa-proxy.type.ts'
import { createJobStub } from '@/test/create-job-result.ts'
import { mockOverlay, overlayMock } from '@/test/mock-overlay.ts'
import { mountComposable } from '@/test/mount-composable.ts'
import { silenceConsoleError } from '@/test/silence-console-error.ts'
import { mockedExport } from '@/test/spy-on-module.ts'
import { KEEP_OVERLAY_OPEN } from '@core/packages/overlay/symbols.ts'
import { flushPromises } from '@vue/test-utils'
import type { Ref } from 'vue'

type EditDrawerOverlay = {
  events: {
    onConfirm: (payload: XoaProxyPayload) => unknown
    onCancel: true
  }
}

const setJob = createJobStub(useXoaProxySetJob)

const proxyResource = mockedExport(useXoaProxy)

const packagesResource = mockedExport(useXoaPackages)

const reloadProxy = vi.fn()

const checkUpdates = vi.fn()

mockOverlay()

const PROXY: XoaProxy = { protocol: 'http:', host: 'proxy.example.org', port: 3128, username: 'admin' }

const PAYLOAD: XoaProxyPayload = { protocol: 'http:', host: 'new-proxy.example.org', port: 8080, password: 'secret' }

beforeEach(() => {
  setJob.reset()
  overlayMock.reset()

  reloadProxy.mockReset()
  reloadProxy.mockResolvedValue(undefined)
  proxyResource.mockReturnValue({ reloadProxy })

  checkUpdates.mockReset()
  checkUpdates.mockResolvedValue(undefined)
  packagesResource.mockReturnValue({ checkUpdates })

  silenceConsoleError()
})

function mountEditProxy(proxy: XoaProxy = PROXY) {
  return mountComposable(() => useEditProxy(proxy)).wrapper.vm
}

function getEditDrawer() {
  return overlayMock.getOverlay<EditDrawerOverlay>()
}

async function confirmDrawer(payload: XoaProxyPayload) {
  const response = getEditDrawer().events.onConfirm(payload)
  await flushPromises()

  return response
}

function findSetPayload() {
  const [payload] = setJob.use.mock.calls[0] as [Ref<XoaProxyPayload | undefined>]

  return payload.value
}

describe('job', () => {
  it('exposes whether the proxy is being edited', () => {
    setJob.setState({ isRunning: true })

    expect(mountEditProxy().isEditingProxy).toBe(true)
  })
})

describe('openEditProxyDrawer', () => {
  it('opens the drawer with the proxy', () => {
    mountEditProxy().openEditProxyDrawer()

    expect(getEditDrawer().open).toHaveBeenCalledWith({ props: expect.objectContaining({ proxy: PROXY }) })
  })
})

describe('drawer', () => {
  it('has no payload before the drawer is confirmed', () => {
    mountEditProxy()

    expect(findSetPayload()).toBeUndefined()
  })

  it('closes the drawer when it is cancelled', () => {
    mountEditProxy()

    expect(getEditDrawer().events.onCancel).toBe(true)
  })

  it('saves the confirmed proxy, reloads it, checks the updates again, then closes the drawer', async () => {
    setJob.run.mockImplementation(async () => expect(findSetPayload()).toEqual(PAYLOAD))
    mountEditProxy()

    const response = await confirmDrawer(PAYLOAD)

    expect(setJob.run).toHaveBeenCalledOnce()
    expect(reloadProxy).toHaveBeenCalledOnce()
    expect(checkUpdates).toHaveBeenCalledOnce()
    expect(response).toBeUndefined()
  })

  it('keeps the drawer open without reloading the proxy nor checking the updates when the save fails', async () => {
    setJob.run.mockRejectedValue(new Error('invalid proxy'))
    mountEditProxy()

    const response = await confirmDrawer(PAYLOAD)

    expect(response).toBe(KEEP_OVERLAY_OPEN)
    expect(reloadProxy).not.toHaveBeenCalled()
    expect(checkUpdates).not.toHaveBeenCalled()
  })
})
