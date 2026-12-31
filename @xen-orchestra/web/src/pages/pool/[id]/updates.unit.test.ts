import PoolUpdatesRun from '@/modules/pool/components/updates/PoolUpdatesRun.vue'
import PoolUpdatesStart from '@/modules/pool/components/updates/PoolUpdatesStart.vue'
import type { useXoPoolMissingPatchesCollection } from '@/modules/pool/remote-resources/use-xo-pool-missing-patches-collection.ts'
import type { useXoPoolRollingUpdatePrecheck } from '@/modules/pool/remote-resources/use-xo-pool-rolling-update-precheck.ts'
import type { useXoPoolTasksCollection } from '@/modules/pool/remote-resources/use-xo-pool-tasks-collection.ts'
import type { useXoTasksConversion } from '@/modules/task/composables/xo-tasks-conversion.composable.ts'
import UpdatesPage from '@/pages/pool/[id]/updates.vue'
import { fetchGet } from '@/shared/utils/fetch.util.ts'
import { createApiError } from '@/test/create-api-error.ts'
import { createPool, OTHER_POOL_ID } from '@/test/create-pool.ts'
import { createPrivilege } from '@/test/create-privilege.ts'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { t } from '@/test/i18n.ts'
import { currentUserMock } from '@/test/mock-xo-current-user.ts'
import { mockXoTaskUtils } from '@/test/mock-xo-task-utils.ts'
import { mockedExport, mockModule } from '@/test/spy-on-module.ts'
import type { PoolRollingUpdateRecovery } from '@vates/types'
import { flushPromises, mount } from '@vue/test-utils'
import { ref } from 'vue'

const LIVE_POLLING_INTERVAL_MS = 5_000

const IDLE_POLLING_INTERVAL_MS = 30_000

const fetchGetMock = mockedExport(fetchGet)

const poolMissingPatches = ref<unknown[]>([])

// What the server answers once the list is reloaded
let reloadedMissingPatches: unknown[] = []

const reloadPoolMissingPatches = vi.fn(async () => {
  poolMissingPatches.value = reloadedMissingPatches
})

mockModule(import('@/modules/pool/remote-resources/use-xo-pool-missing-patches-collection.ts'), () => ({
  useXoPoolMissingPatchesCollection: (() => ({
    poolMissingPatches,
    reloadPoolMissingPatches,
    arePoolMissingPatchesReady: ref(true),
    hasPoolMissingPatchesError: ref(false),
  })) as unknown as typeof useXoPoolMissingPatchesCollection,
}))

mockModule(import('@/modules/pool/remote-resources/use-xo-pool-rolling-update-precheck.ts'), () => ({
  useXoPoolRollingUpdatePrecheck: (() => ({
    checks: ref([]),
    isPrecheckReady: ref(true),
    hasPrecheckError: ref(false),
  })) as unknown as typeof useXoPoolRollingUpdatePrecheck,
}))

mockModule(import('@/modules/pool/remote-resources/use-xo-pool-tasks-collection.ts'), () => ({
  useXoPoolTasksCollection: (() => ({
    getTaskById: () => undefined,
    sortedTasks: ref([]),
  })) as unknown as typeof useXoPoolTasksCollection,
}))

mockModule(import('@/modules/task/composables/xo-tasks-conversion.composable.ts'), () => ({
  useXoTasksConversion: (() => ({ convertedTasks: ref([]) })) as unknown as typeof useXoTasksConversion,
}))

mockXoTaskUtils()

// The page reads the status only
const RUNNING = { status: 'running', hosts: {}, vmConflicts: [] } as unknown as PoolRollingUpdateRecovery

beforeEach(() => {
  vi.useFakeTimers()

  poolMissingPatches.value = [{ name: 'xapi' }]
  reloadedMissingPatches = []
  reloadPoolMissingPatches.mockClear()
})

afterEach(() => {
  vi.useRealTimers()
})

// Mounts the page on a running run, then lets the run end without leaving a record
async function mountPageOnRunWhichClosesItself() {
  fetchGetMock.mockResolvedValue(RUNNING)

  const wrapper = mount(UpdatesPage, {
    props: { pool: createPool() },
    global: createGlobalTestConfig({ stubs: { PoolUpdatesRun: true, PoolUpdatesStart: true, TaskSidePanel: true } }),
  })

  await flushPromises()

  expect(wrapper.findComponent(PoolUpdatesRun).exists()).toBe(true)

  fetchGetMock.mockRejectedValue(createApiError(404, { data: { type: 'rollingUpdateRecovery' } }))

  await vi.advanceTimersByTimeAsync(LIVE_POLLING_INTERVAL_MS)
  await flushPromises()

  return wrapper
}

describe('run which closes itself', () => {
  it('reloads the missing patches and shows the pool as up to date', async () => {
    const wrapper = await mountPageOnRunWhichClosesItself()

    expect(reloadPoolMissingPatches).toHaveBeenCalledOnce()
    expect(wrapper.text()).toContain(t('rolling-update:pool-up-to-date'))
    expect(wrapper.findComponent(PoolUpdatesStart).exists()).toBe(false)
  })

  // The list still holds the patches the run installed: the start would offer them again
  it('does not show the start while the missing patches are reloaded', async () => {
    let endReload = () => {}

    reloadPoolMissingPatches.mockImplementationOnce(
      () =>
        new Promise<void>(resolve => {
          endReload = resolve
        })
    )

    const wrapper = await mountPageOnRunWhichClosesItself()

    expect(reloadPoolMissingPatches).toHaveBeenCalledOnce()
    expect(wrapper.findComponent(PoolUpdatesStart).exists()).toBe(false)

    reloadedMissingPatches = [{ name: 'xapi' }]
    poolMissingPatches.value = reloadedMissingPatches
    endReload()
    await flushPromises()

    expect(wrapper.findComponent(PoolUpdatesStart).exists()).toBe(true)
  })

  it('goes back to the start when patches are still missing', async () => {
    reloadedMissingPatches = [{ name: 'xapi' }]

    const wrapper = await mountPageOnRunWhichClosesItself()

    expect(reloadPoolMissingPatches).toHaveBeenCalledOnce()
    expect(wrapper.findComponent(PoolUpdatesStart).exists()).toBe(true)
  })
})

describe('run which is closed', () => {
  async function mountPageOnRunThenClose(status: 'succeeded' | 'failed') {
    fetchGetMock.mockResolvedValue({ ...RUNNING, status })

    const wrapper = mount(UpdatesPage, {
      props: { pool: createPool() },
      global: createGlobalTestConfig({ stubs: { PoolUpdatesRun: true, PoolUpdatesStart: true, TaskSidePanel: true } }),
    })

    await flushPromises()

    expect(wrapper.findComponent(PoolUpdatesRun).exists()).toBe(true)

    fetchGetMock.mockRejectedValue(createApiError(404, { data: { type: 'rollingUpdateRecovery' } }))

    await vi.advanceTimersByTimeAsync(IDLE_POLLING_INTERVAL_MS)
    await flushPromises()

    return wrapper
  }

  it('shows the pool as up to date once a run which succeeded is closed', async () => {
    const wrapper = await mountPageOnRunThenClose('succeeded')

    expect(reloadPoolMissingPatches).toHaveBeenCalledOnce()
    expect(wrapper.text()).toContain(t('rolling-update:pool-up-to-date'))
  })

  it('goes back to the start once a run which failed is closed', async () => {
    const wrapper = await mountPageOnRunThenClose('failed')

    expect(reloadPoolMissingPatches).toHaveBeenCalledOnce()
    expect(wrapper.findComponent(PoolUpdatesStart).exists()).toBe(true)
  })
})

describe('pool change', () => {
  it('does not take the record of the previous pool for a closed run', async () => {
    fetchGetMock.mockResolvedValue({ ...RUNNING, status: 'succeeded' })

    const wrapper = mount(UpdatesPage, {
      props: { pool: createPool() },
      global: createGlobalTestConfig({ stubs: { PoolUpdatesRun: true, PoolUpdatesStart: true, TaskSidePanel: true } }),
    })

    await flushPromises()

    fetchGetMock.mockRejectedValue(createApiError(404, { data: { type: 'rollingUpdateRecovery' } }))

    await wrapper.setProps({ pool: createPool({ id: OTHER_POOL_ID }) })
    await flushPromises()

    expect(reloadPoolMissingPatches).not.toHaveBeenCalled()
    expect(wrapper.findComponent(PoolUpdatesStart).exists()).toBe(true)
  })
})

describe('privilege to run a rolling update', () => {
  function mountPage() {
    return mount(UpdatesPage, {
      props: { pool: createPool() },
      global: createGlobalTestConfig({ stubs: { PoolUpdatesRun: true, PoolUpdatesStart: true, TaskSidePanel: true } }),
    })
  }

  it('shows a restricted start, without reading the record, to a user without it', async () => {
    currentUserMock.logInUser()

    const wrapper = mountPage()
    await flushPromises()

    expect(fetchGetMock).not.toHaveBeenCalled()
    expect(wrapper.findComponent(PoolUpdatesStart).props('restricted')).toBe(true)
  })

  it('reads the record and shows the run to a user with it', async () => {
    currentUserMock.logInUser([createPrivilege({ resource: 'pool', action: 'rolling-update' })])
    fetchGetMock.mockResolvedValue(RUNNING)

    const wrapper = mountPage()
    await flushPromises()

    expect(wrapper.findComponent(PoolUpdatesRun).exists()).toBe(true)
  })

  it('shows a start which is not restricted to a user with it', async () => {
    currentUserMock.logInUser([createPrivilege({ resource: 'pool', action: 'rolling-update' })])
    fetchGetMock.mockRejectedValue(createApiError(404, { data: { type: 'rollingUpdateRecovery' } }))

    const wrapper = mountPage()
    await flushPromises()

    expect(wrapper.findComponent(PoolUpdatesStart).props('restricted')).toBe(false)
  })
})
