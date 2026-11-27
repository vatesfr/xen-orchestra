import { useXoPluginDrawerJob } from '@/modules/plugin/composables/use-xo-plugin-drawer-job.composable.ts'
import type { useXoPluginConfigureJob } from '@/modules/plugin/jobs/xo-plugin-configure.job.ts'
import type { FrontXoPlugin } from '@/modules/plugin/remote-resources/use-xo-plugin-collection.ts'
import { createJobStub } from '@/test/create-job-result.ts'
import { createPlugin } from '@/test/create-plugin.ts'
import { itOpensDrawer, itRunsJobFromDrawer } from '@/test/drawer-job.ts'
import { itExposesJobState } from '@/test/job-cases.ts'
import { overlayMock, mockOverlay } from '@/test/mock-overlay.ts'
import { mountComposable } from '@/test/mount-composable.ts'
import { silenceConsoleError } from '@/test/silence-console-error.ts'

// The job the composable is given
const job = createJobStub()

const drawer = vi.fn()

mockOverlay()

const PAYLOAD = { to: 'admin@example.org' }

beforeEach(() => {
  job.reset()
  overlayMock.reset()

  silenceConsoleError()
})

function mountDrawerJob(plugin: FrontXoPlugin = createPlugin()) {
  return mountComposable(() =>
    useXoPluginDrawerJob(plugin, { useJob: job.use as unknown as typeof useXoPluginConfigureJob, drawer })
  ).wrapper.vm
}

describe('job', () => {
  itExposesJobState('exposes whether the job can run, is running, and why it cannot run', {
    job,
    mount: () => mountDrawerJob(),
  })
})

describe('openDrawer', () => {
  const plugin = createPlugin({ name: 'transport-slack' })

  itOpensDrawer('opens the given drawer with the plugin', {
    open: () => mountDrawerJob(plugin).openDrawer(),
    drawer,
    props: expect.objectContaining({ plugin }),
  })
})

describe('drawer', () => {
  itRunsJobFromDrawer({
    target: { subject: 'plugin', create: () => createPlugin({ name: 'transport-slack' }) },
    mount: mountDrawerJob,
    job,
    payload: PAYLOAD,
    errorMessage: 'SMTP connection refused',
  })
})
