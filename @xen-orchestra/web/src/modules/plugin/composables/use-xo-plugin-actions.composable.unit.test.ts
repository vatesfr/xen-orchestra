import PluginConfigurationDrawer from '@/modules/plugin/components/drawer/PluginConfigurationDrawer.vue'
import PluginTestDrawer from '@/modules/plugin/components/drawer/PluginTestDrawer.vue'
import { useXoPluginActions } from '@/modules/plugin/composables/use-xo-plugin-actions.composable.ts'
import { useXoPluginConfigurationDelete } from '@/modules/plugin/composables/use-xo-plugin-configuration-delete.composable.ts'
import { useXoPluginDrawerJob } from '@/modules/plugin/composables/use-xo-plugin-drawer-job.composable.ts'
import { useXoPluginAutoloadJob } from '@/modules/plugin/jobs/xo-plugin-autoload.job.ts'
import { useXoPluginChangeStateJob } from '@/modules/plugin/jobs/xo-plugin-change-state.job.ts'
import { useXoPluginConfigureJob } from '@/modules/plugin/jobs/xo-plugin-configure.job.ts'
import { useXoPluginTestJob } from '@/modules/plugin/jobs/xo-plugin-test.job.ts'
import type { FrontXoPlugin } from '@/modules/plugin/remote-resources/use-xo-plugin-collection.ts'
import { itRunsJobFromAction } from '@/test/action-item-job.ts'
import { createJobStub, type JobResultState, toJobComposableResult } from '@/test/create-job-result.ts'
import { createPlugin } from '@/test/create-plugin.ts'
import { t } from '@/test/i18n.ts'
import { mountComposable } from '@/test/mount-composable.ts'
import { mockedExport } from '@/test/spy-on-module.ts'
import type { LeafActionItem } from '@core/components/menu/VtsActionsMenu.vue'
import { toValue } from 'vue'

// The composables open overlays and run jobs, which call the REST API
const changeStateJob = createJobStub(useXoPluginChangeStateJob)
const autoloadJob = createJobStub(useXoPluginAutoloadJob)
const deleteJob = createJobStub(useXoPluginConfigurationDelete, result =>
  toJobComposableResult(result, 'deleteConfiguration', 'isDeletingConfiguration')
)

// Both drawer actions use the same composable, told apart by the job they run
const useDrawerJob = mockedExport(useXoPluginDrawerJob)

function createDrawerJobStub() {
  return createJobStub(undefined, ({ run, ...state }) => ({ openDrawer: run, ...state }))
}

const configureJob = createDrawerJobStub()
const testJob = createDrawerJobStub()

const drawerJobs = new Map<unknown, typeof configureJob>([
  [useXoPluginConfigureJob, configureJob],
  [useXoPluginTestJob, testJob],
])

beforeEach(() => {
  changeStateJob.reset()
  autoloadJob.reset()
  deleteJob.reset()
  configureJob.reset()
  testJob.reset()

  useDrawerJob.mockImplementation((_plugin, { useJob }) => drawerJobs.get(useJob)?.use())
})

const RUNNING: JobResultState = { canRun: false, isRunning: true }

function mountActions(plugin: FrontXoPlugin = createPlugin()) {
  return mountComposable(() => useXoPluginActions(plugin)).wrapper.vm
}

// The jobs receive the targeted state as a getter
function findTargetedState(useJob: typeof changeStateJob.use) {
  const [, state] = useJob.mock.lastCall ?? []

  return toValue(state)
}

type StateActionCase = [
  action: 'loadAction' | 'autoloadAction',
  {
    field: 'loaded' | 'autoload'
    target: string
    targets: { value: boolean | undefined; label: string; icon: string; targetedState: boolean }[]
    useJob: typeof changeStateJob.use
    run: typeof changeStateJob.run
    setJobState: (state: JobResultState) => void
    errorMessage: string
    disabledWhile: Record<string, () => void>
  },
]

const STATE_ACTIONS: StateActionCase[] = [
  [
    'loadAction',
    {
      field: 'loaded',
      target: 'state',
      targets: [
        { value: true, label: 'action:unload', icon: 'action:disconnect', targetedState: false },
        { value: false, label: 'action:load', icon: 'action:connect', targetedState: true },
        { value: undefined, label: 'action:load', icon: 'action:connect', targetedState: true },
      ],
      useJob: changeStateJob.use,
      run: changeStateJob.run,
      setJobState: state => changeStateJob.setState(state),
      errorMessage: 'not configured',
      disabledWhile: {
        'the autoload is being updated': () => autoloadJob.setState(RUNNING),
        'the plugin is being tested': () => testJob.setState(RUNNING),
      },
    },
  ],
  [
    'autoloadAction',
    {
      field: 'autoload',
      target: 'autoload',
      targets: [
        { value: true, label: 'action:disable-load-at-startup', icon: 'action:change-state', targetedState: false },
        { value: false, label: 'action:enable-load-at-startup', icon: 'action:change-state', targetedState: true },
      ],
      useJob: autoloadJob.use,
      run: autoloadJob.run,
      setJobState: state => autoloadJob.setState(state),
      errorMessage: 'missing plugin',
      disabledWhile: { 'the plugin is being loaded or unloaded': () => changeStateJob.setState(RUNNING) },
    },
  ],
]

describe.each(STATE_ACTIONS)(
  '%s',
  (action, { field, target, targets, useJob, run, setJobState, errorMessage, disabledWhile }) => {
    it.each(targets)(
      `targets the opposite ${target} of a plugin with $value as ${field}`,
      ({ value, label, icon, targetedState }) => {
        const actionItem = mountActions(createPlugin({ [field]: value }))[action]

        expect({ label: actionItem.label, icon: actionItem.icon }).toEqual({ label: t(label), icon })
        expect(findTargetedState(useJob)).toBe(targetedState)
      }
    )

    itRunsJobFromAction({
      getAction: () => mountActions()[action],
      setJobState,
      errorMessage,
      click: { run },
      disabledWhile,
    })
  }
)

describe('drawers', () => {
  it.each([
    { useJob: useXoPluginConfigureJob, drawer: PluginConfigurationDrawer, name: 'configuration' },
    { useJob: useXoPluginTestJob, drawer: PluginTestDrawer, name: 'test' },
  ])('runs the $name job from its drawer', async ({ useJob, drawer }) => {
    mountActions()

    const [, options] = useDrawerJob.mock.calls.find(([, options]) => options.useJob === useJob) ?? []

    expect((await options.drawer()).default).toBe(drawer)
  })
})

type DrawerActionCase = [
  action: 'configureAction' | 'testAction',
  {
    job: typeof configureJob
    drawer: string
    item: Partial<LeafActionItem>
    errorMessage: string
    disabledWhile: Record<string, () => void>
  },
]

const DRAWER_ACTIONS: DrawerActionCase[] = [
  [
    'configureAction',
    {
      job: configureJob,
      drawer: 'configuration',
      item: { label: t('action:configure'), icon: 'action:edit' },
      errorMessage: 'not configurable',
      disabledWhile: { 'the configuration is being deleted': () => deleteJob.setState(RUNNING) },
    },
  ],
  [
    'testAction',
    {
      job: testJob,
      drawer: 'test',
      item: { label: t('action:test-plugin'), icon: 'action:scan' },
      errorMessage: 'not loaded',
      disabledWhile: { 'the plugin is being loaded or unloaded': () => changeStateJob.setState(RUNNING) },
    },
  ],
]

describe.each(DRAWER_ACTIONS)('%s', (action, { job, drawer, item, errorMessage, disabledWhile }) => {
  itRunsJobFromAction({
    getAction: () => mountActions()[action],
    setJobState: state => job.setState(state),
    errorMessage,
    click: { run: job.run, name: `opens the ${drawer} drawer on click`, item },
    disabledWhile,
  })
})

describe('deleteConfigurationAction', () => {
  itRunsJobFromAction({
    getAction: () => mountActions().deleteConfigurationAction,
    setJobState: state => deleteJob.setState(state),
    errorMessage: 'plugin loaded',
    click: {
      run: deleteJob.run,
      name: 'asks to delete the configuration on click, apart from the other actions',
      item: { label: t('action:delete-configuration'), icon: 'action:delete', accent: 'danger', separator: true },
    },
    disabledWhile: {
      'the configuration is being saved': () => configureJob.setState(RUNNING),
    },
  })
})

describe('moreActions', () => {
  it('lists the secondary actions, the deletion last', () => {
    const { moreActions, autoloadAction, testAction, deleteConfigurationAction } = mountActions()

    expect(moreActions).toEqual([autoloadAction, testAction, deleteConfigurationAction])
  })
})
