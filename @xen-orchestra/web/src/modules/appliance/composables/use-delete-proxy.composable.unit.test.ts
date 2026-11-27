import { useDeleteProxy } from '@/modules/appliance/composables/use-delete-proxy.composable.ts'
import { useXoaProxyDeleteJob } from '@/modules/appliance/jobs/xoa-proxy-delete.job.ts'
import { useXoaProxy } from '@/modules/appliance/remote-resources/use-xoa-proxy.ts'
import type { XoaProxy } from '@/modules/appliance/types/xoa-proxy.type.ts'
import { createJobStub } from '@/test/create-job-result.ts'
import { t } from '@/test/i18n.ts'
import { mockOverlay, overlayMock } from '@/test/mock-overlay.ts'
import { mountComposable } from '@/test/mount-composable.ts'
import { silenceConsoleError } from '@/test/silence-console-error.ts'
import { mockedExport } from '@/test/spy-on-module.ts'
import { flushPromises } from '@vue/test-utils'

type DeleteModalOpening = {
  events: { onConfirm: () => unknown }
}

const deleteJob = createJobStub(useXoaProxyDeleteJob)

const proxyResource = mockedExport(useXoaProxy)

const reloadProxy = vi.fn()

mockOverlay()

const PROXY: XoaProxy = { protocol: 'http:', host: 'proxy.example.org', port: 3128 }

beforeEach(() => {
  deleteJob.reset()
  overlayMock.reset()

  reloadProxy.mockReset()
  reloadProxy.mockResolvedValue(undefined)
  proxyResource.mockReturnValue({ reloadProxy })

  silenceConsoleError()
})

function mountDeleteProxy() {
  return mountComposable(() => useDeleteProxy(PROXY)).wrapper.vm
}

function getDeleteModal() {
  return overlayMock.getOverlay()
}

// The events of the delete modal are given when opening it
function openDeleteModal() {
  mountDeleteProxy().openDeleteProxyModal()

  return getDeleteModal().open.mock.lastCall?.[0] as DeleteModalOpening
}

describe('job', () => {
  it('exposes whether the proxy is being deleted', () => {
    deleteJob.setState({ isRunning: true })

    expect(mountDeleteProxy().isDeletingProxy).toBe(true)
  })
})

describe('openDeleteProxyModal', () => {
  it('opens the delete modal named after the address of the proxy', () => {
    mountDeleteProxy().openDeleteProxyModal()

    expect(getDeleteModal().open).toHaveBeenCalledWith(
      expect.objectContaining({
        props: {
          accent: 'danger',
          subject: 'proxy.example.org:3128',
          description: t('modal:delete-proxy-message'),
          confirmLabel: t('action:delete-proxy'),
        },
      })
    )
  })
})

describe('on confirm', () => {
  it('closes the modal without waiting for the deletion', () => {
    deleteJob.run.mockReturnValue(new Promise(() => {}))

    expect(openDeleteModal().events.onConfirm()).toBeUndefined()
  })

  it('deletes the proxy, then reloads it', async () => {
    openDeleteModal().events.onConfirm()
    await flushPromises()

    expect(deleteJob.run).toHaveBeenCalledOnce()
    expect(reloadProxy).toHaveBeenCalledOnce()
  })

  it('does not reload the proxy when the deletion fails', async () => {
    deleteJob.run.mockRejectedValue(new Error('proxy not deleted'))

    openDeleteModal().events.onConfirm()
    await flushPromises()

    expect(reloadProxy).not.toHaveBeenCalled()
  })
})
