import { useXoProxyEdit } from '@/modules/proxy/composables/use-xo-proxy-edit.composable.ts'
import type { XoProxyEditPayload } from '@/modules/proxy/jobs/xo-proxy-edit-args.ts'
import { useXoProxyEditJob } from '@/modules/proxy/jobs/xo-proxy-edit.job.ts'
import { createJobStub } from '@/test/create-job-result.ts'
import { createProxy } from '@/test/create-proxy.ts'
import { t } from '@/test/i18n.ts'
import { mockOverlay, overlayMock } from '@/test/mock-overlay.ts'
import { mountComposable } from '@/test/mount-composable.ts'
import { silenceConsoleError } from '@/test/silence-console-error.ts'
import { KEEP_OVERLAY_OPEN } from '@core/packages/overlay/symbols.ts'
import { toValue } from 'vue'

type EditDrawer = { events: { onConfirm: (payload: XoProxyEditPayload) => Promise<unknown> } }

const editJob = createJobStub(useXoProxyEditJob)

mockOverlay()

beforeEach(() => {
  editJob.reset()
  overlayMock.reset()
})

const proxy = createProxy()

const PAYLOAD: XoProxyEditPayload = { name: 'Proxy site B', address: null }

function mountEdit() {
  const result = mountComposable(() => useXoProxyEdit(() => proxy)).wrapper.vm

  return { result, editDrawer: overlayMock.getOverlay<EditDrawer>() }
}

describe('editAction', () => {
  it('reflects the state of the job', () => {
    editJob.setState({ canRun: false, isRunning: true, errorMessage: t('job:proxy-edit:in-progress') })

    expect(mountEdit().result.editAction).toMatchObject({
      disabled: true,
      busy: true,
      hint: t('job:proxy-edit:in-progress'),
    })
  })

  it('opens the edit drawer of the proxy', () => {
    const { result, editDrawer } = mountEdit()

    result.editAction.onClick?.()

    expect(editDrawer.open).toHaveBeenCalledWith({ props: { proxy } })
  })
})

describe('on confirm', () => {
  it('runs the job with the payload of the drawer, then closes it', async () => {
    const { editDrawer } = mountEdit()

    expect(await editDrawer.events.onConfirm(PAYLOAD)).toBeUndefined()

    expect(toValue(editJob.use.mock.lastCall?.[1])).toEqual(PAYLOAD)
    expect(editJob.run).toHaveBeenCalledOnce()
  })

  it('keeps the drawer open when the job fails', async () => {
    silenceConsoleError()
    editJob.run.mockRejectedValue(new Error('request failed'))
    const { editDrawer } = mountEdit()

    expect(await editDrawer.events.onConfirm(PAYLOAD)).toBe(KEEP_OVERLAY_OPEN)
  })
})
