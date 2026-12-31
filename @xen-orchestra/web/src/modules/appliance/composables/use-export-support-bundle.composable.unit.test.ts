import { useExportSupportBundle } from '@/modules/appliance/composables/use-export-support-bundle.composable.ts'
import { useSupportBundleExportJob } from '@/modules/appliance/jobs/support-bundle-export.job.ts'
import type { SupportBundlePayload } from '@/modules/appliance/types/support-bundle.type.ts'
import { createJobStub } from '@/test/create-job-result.ts'
import { mockOverlay, overlayMock } from '@/test/mock-overlay.ts'
import { mountComposable } from '@/test/mount-composable.ts'
import { silenceConsoleError } from '@/test/silence-console-error.ts'
import { KEEP_OVERLAY_OPEN } from '@core/packages/overlay/symbols.ts'
import type { Ref } from 'vue'

type ExportDrawerOverlay = {
  events: {
    onConfirm: (payload: SupportBundlePayload) => Promise<unknown>
    onCancel: true
  }
}

const exportJob = createJobStub(useSupportBundleExportJob)

mockOverlay()

const PAYLOAD: SupportBundlePayload = { passphrase: 'secret', anonymize: false, groups: ['tasks'] }

beforeEach(() => {
  exportJob.reset()
  overlayMock.reset()
  silenceConsoleError()
})

function openDrawer() {
  const { openExportSupportBundleDrawer } = mountComposable(() => useExportSupportBundle()).wrapper.vm
  openExportSupportBundleDrawer()

  const drawer = overlayMock.getOverlay<ExportDrawerOverlay>()
  const [{ props }] = drawer.open.mock.calls[0] as unknown as [{ props: { errorMessage?: string } }]

  return { ...drawer, props }
}

it('exports the confirmed bundle, then closes the drawer', async () => {
  const { events, props } = openDrawer()
  exportJob.run.mockImplementation(async () => {
    const [payload] = exportJob.use.mock.calls[0] as unknown as [Ref<SupportBundlePayload | undefined>]
    expect(payload.value).toEqual(PAYLOAD)
  })

  expect(await events.onConfirm(PAYLOAD)).toBeUndefined()
  expect(exportJob.run).toHaveBeenCalledOnce()
  expect(props.errorMessage).toBeUndefined()
})

it('keeps the drawer open with an error when the export fails, until the next try', async () => {
  const { events, props } = openDrawer()
  exportJob.run.mockRejectedValueOnce(new Error('interrupted'))

  expect(await events.onConfirm(PAYLOAD)).toBe(KEEP_OVERLAY_OPEN)
  expect(props.errorMessage).toEqual(expect.any(String))

  await events.onConfirm(PAYLOAD)
  expect(props.errorMessage).toBeUndefined()
})
