import { useXoPluginChangeStateJob } from '@/modules/plugin/jobs/xo-plugin-change-state.job.ts'
import type { FrontXoPlugin } from '@/modules/plugin/remote-resources/use-xo-plugin-collection.ts'
import { fetchPatch, fetchPost } from '@/shared/utils/fetch.util.ts'
import { createPlugin } from '@/test/create-plugin.ts'
import { t } from '@/test/i18n.ts'
import {
  itCanRun,
  itCannotRun,
  itMonitorsTask,
  itRejectsWithoutRequest,
  itRejectsWithRequestError,
  itReportsRunning,
} from '@/test/job-cases.ts'
import { answerPostsWithTask, taskUtilsMock, mockXoTaskUtils } from '@/test/mock-xo-task-utils.ts'
import { mountComposable } from '@/test/mount-composable.ts'
import { silenceConsoleError } from '@/test/silence-console-error.ts'
import { mockedExport } from '@/test/spy-on-module.ts'

const post = mockedExport(fetchPost)
const patch = mockedExport(fetchPatch)

const { monitorTask } = taskUtilsMock

// The task collection would open an SSE subscription
mockXoTaskUtils()

beforeEach(() => {
  vi.restoreAllMocks()
  taskUtilsMock.reset()

  answerPostsWithTask(post)
  patch.mockResolvedValue(undefined)
})

const unloadedPlugin = createPlugin({ loaded: false })

const loadedPlugin = createPlugin({ loaded: true, unloadable: true })

function mountChangeStateJob(plugin: FrontXoPlugin | undefined, loaded: boolean) {
  return mountComposable(() => useXoPluginChangeStateJob(plugin, loaded)).wrapper.vm
}

describe('run', () => {
  itMonitorsTask(
    post,
    [
      { plugin: unloadedPlugin, loaded: true, action: 'load' },
      { plugin: loadedPlugin, loaded: false, action: 'unload' },
    ].map(({ plugin, loaded, action }) => ({
      name: `runs the ${action} action, waits for the task and syncs the autoload`,
      url: `plugins/transport-email/actions/${action}`,
      run: () => mountChangeStateJob(plugin, loaded).run(),
      expectAfter: () => expect(patch).toHaveBeenCalledWith('plugins/transport-email', { autoload: loaded }),
    }))
  )

  it('succeeds when only the autoload update fails', async () => {
    silenceConsoleError()
    patch.mockRejectedValue(new Error('autoload update failed'))

    await expect(mountChangeStateJob(unloadedPlugin, true).run()).resolves.toBeUndefined()
  })

  itRejectsWithRequestError('fails, without syncing the autoload, when the task fails', {
    request: monitorTask,
    errorMessage: 'plugin load failed',
    run: () => mountChangeStateJob(unloadedPlugin, true).run(),
    expectAfter: () => expect(patch).not.toHaveBeenCalled(),
  })

  itRejectsWithoutRequest(post, [
    {
      name: 'does not run when the plugin cannot change state',
      errorMessage: t('job:plugin-change-state:already-loaded'),
      run: () => mountChangeStateJob(loadedPlugin, true).run(),
    },
  ])
})

describe('validate', () => {
  itCanRun(
    [
      { plugin: unloadedPlugin, loaded: true },
      { plugin: loadedPlugin, loaded: false },
    ].map(({ plugin, loaded }) => ({
      name: `can run when loaded becomes ${loaded}`,
      mountJob: () => mountChangeStateJob(plugin, loaded),
    }))
  )

  itCannotRun([
    {
      name: 'cannot run without plugin',
      mountJob: () => mountChangeStateJob(undefined, true),
      errorMessage: t('job:plugin-change-state:missing-plugin'),
    },
    {
      name: 'cannot run to load a loaded plugin',
      mountJob: () => mountChangeStateJob(loadedPlugin, true),
      errorMessage: t('job:plugin-change-state:already-loaded'),
    },
    {
      name: 'cannot run to load a plugin which is not configured',
      mountJob: () => mountChangeStateJob(createPlugin({ loaded: false, configured: false }), true),
      errorMessage: t('job:plugin-change-state:not-configured'),
    },
    {
      name: 'cannot run to unload an unloaded plugin',
      mountJob: () => mountChangeStateJob(unloadedPlugin, false),
      errorMessage: t('job:plugin-change-state:already-unloaded'),
    },
    {
      name: 'cannot run to unload a plugin which cannot be unloaded',
      mountJob: () => mountChangeStateJob(createPlugin({ loaded: true, unloadable: false }), false),
      errorMessage: t('job:plugin-change-state:not-unloadable'),
    },
  ])

  itReportsRunning(
    (
      [
        { plugin: unloadedPlugin, loaded: true, key: 'job:plugin-change-state:load-in-progress' },
        { plugin: loadedPlugin, loaded: false, key: 'job:plugin-change-state:unload-in-progress' },
      ] as const
    ).map(({ plugin, loaded, key }) => ({
      name: `cannot run while it runs, with the ${key} message`,
      request: post,
      mountJob: () => mountChangeStateJob(plugin, loaded),
      errorMessage: t(key),
    }))
  )
})
