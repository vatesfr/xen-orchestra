import { useBackupArchiveHealthCheck } from '@/modules/backup-archive/composables/use-backup-archive-health-check.composable.ts'
import { useXoBackupArchiveHealthCheckJob } from '@/modules/backup-archive/jobs/xo-backup-archive-health-check.job.ts'
import type { FrontXoSr } from '@/modules/storage-repository/remote-resources/use-xo-sr-collection.ts'
import { createJobResult } from '@/test/create-job-result.ts'
import { createVmBackupArchive } from '@/test/create-vm-backup-archive.ts'
import { mockOverlay, overlayMock } from '@/test/mock-overlay.ts'
import { mountComposable } from '@/test/mount-composable.ts'
import { mockedExport } from '@/test/spy-on-module.ts'
import { flushPromises } from '@vue/test-utils'
import type { Ref } from 'vue'

type OverlayEvents = Record<string, ((...args: unknown[]) => unknown) | true>

const useXoBackupArchiveHealthCheckJobMock = mockedExport(useXoBackupArchiveHealthCheckJob)

const runMock = vi.fn()

mockOverlay()

const SR_ID = 'sr-1' as FrontXoSr['id']

// Each `run()` records the SR the job was given at that moment
let runSrIds: (string | undefined)[]

function getDrawer() {
  const overlay = overlayMock.getOverlays<{ events: OverlayEvents }>().find(overlay => 'onConfirm' in overlay.events)

  if (overlay === undefined) {
    throw new Error('No overlay handles "onConfirm"')
  }

  return overlay
}

beforeEach(() => {
  runMock.mockReset()
  overlayMock.reset()

  runSrIds = []

  useXoBackupArchiveHealthCheckJobMock.mockImplementation((_backupArchives: unknown, srIdRef: Ref<string | undefined>) => {
    runMock.mockImplementation(() => {
      runSrIds.push(srIdRef.value)
    })

    return createJobResult(runMock)
  })
})

function mountHealthCheck() {
  return mountComposable(() => useBackupArchiveHealthCheck(createVmBackupArchive())).wrapper.vm
}

it('opens the health check drawer', () => {
  mountHealthCheck().healthCheckBackupArchive()

  expect(getDrawer().open).toHaveBeenCalledOnce()
})

it('runs the health check on the SR chosen in the drawer, without waiting for it', async () => {
  mountHealthCheck()
  const { events } = getDrawer()

  if (events.onConfirm === true) {
    throw new Error('The drawer confirmation is not handled')
  }

  events.onConfirm(SR_ID)
  await flushPromises()

  expect(runMock).toHaveBeenCalledWith({ detached: true })
  expect(runSrIds).toEqual([SR_ID])
})
