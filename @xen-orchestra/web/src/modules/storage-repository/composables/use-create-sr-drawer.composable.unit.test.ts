import type { FrontXoHost } from '@/modules/host/remote-resources/use-xo-host-collection.ts'
import type { FrontXoPool } from '@/modules/pool/remote-resources/use-xo-pool-collection.ts'
import { useCreateSrDrawer } from '@/modules/storage-repository/composables/use-create-sr-drawer.composable.ts'
import { type NewSrRestPayload, useXoSrCreateJob } from '@/modules/storage-repository/jobs/xo-sr-create.job.ts'
import { createJobStub } from '@/test/create-job-result.ts'
import { findCreationJobArgs, itRunsJobFromDrawer } from '@/test/drawer-job.ts'
import { mockOverlay, overlayMock } from '@/test/mock-overlay.ts'
import { mountComposable } from '@/test/mount-composable.ts'
import { silenceConsoleError } from '@/test/silence-console-error.ts'

const createJob = createJobStub(useXoSrCreateJob)

mockOverlay()

const PAYLOAD: NewSrRestPayload = {
  hostId: 'host-456' as FrontXoHost['id'],
  name_label: 'My SR',
  SR_type: 'ext',
  device_config: { device: '/dev/sdb' },
}

beforeEach(() => {
  createJob.reset()
  overlayMock.reset()

  silenceConsoleError()
})

function mountCreateSrDrawer() {
  return mountComposable(() => useCreateSrDrawer()).wrapper.vm
}

it('opens the drawer on the given pool and host', () => {
  const context = { poolId: 'pool-789' as FrontXoPool['id'], hostId: 'host-456' as FrontXoHost['id'] }

  mountCreateSrDrawer().openCreateSrDrawer(context)

  expect(overlayMock.getOverlay().open).toHaveBeenCalledWith({ props: context })
})

describe('drawer', () => {
  itRunsJobFromDrawer({
    mount: mountCreateSrDrawer,
    run: createJob.run,
    findJobArgs: () => findCreationJobArgs(createJob),
    payload: PAYLOAD,
    result: 'sr-new',
    errorMessage: 'Job failed',
  })
})
