import PoolUpdatesStart from '@/modules/pool/components/updates/PoolUpdatesStart.vue'
import type { useXoPoolMissingPatchesCollection } from '@/modules/pool/remote-resources/use-xo-pool-missing-patches-collection.ts'
import type { useXoPoolRollingUpdatePrecheck } from '@/modules/pool/remote-resources/use-xo-pool-rolling-update-precheck.ts'
import type { FrontXoSchedule } from '@/modules/schedule/remote-resources/use-xo-schedule-collection.ts'
import { createPool } from '@/test/create-pool.ts'
import { createSchedule } from '@/test/create-schedule.ts'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { t } from '@/test/i18n.ts'
import { isRemoteResourceEnabled } from '@/test/is-remote-resource-enabled.ts'
import { mockXoCollections, xoCollectionsMock } from '@/test/mock-xo-collections.ts'
import { mockXoRoutes } from '@/test/mock-xo-routes.ts'
import { mockXoScheduleCollection, scheduleCollectionMock } from '@/test/mock-xo-schedule-collection.ts'
import { mockXoVmCollection, vmCollectionMock } from '@/test/mock-xo-vm-collection.ts'
import { mockModule } from '@/test/spy-on-module.ts'
import UiLink from '@core/components/ui/link/UiLink.vue'
import { getUiButton } from '@core-test/get-button.ts'
import type { PoolRollingUpdatePrecheck } from '@vates/types'
import { mount } from '@vue/test-utils'
import { ref } from 'vue'

const SCHEDULE_ID = 'schedule-42' as FrontXoSchedule['id']

const checks = ref<PoolRollingUpdatePrecheck[]>([])

mockXoRoutes()

mockModule(import('@/modules/pool/remote-resources/use-xo-pool-missing-patches-collection.ts'), () => ({
  useXoPoolMissingPatchesCollection: (() => ({
    poolMissingPatches: ref([]),
    arePoolMissingPatchesReady: ref(true),
    hasPoolMissingPatchesError: ref(false),
  })) as unknown as typeof useXoPoolMissingPatchesCollection,
}))

const useXoPoolRollingUpdatePrecheckMock = vi.fn(() => ({
  checks,
  isPrecheckReady: ref(true),
  hasPrecheckError: ref(false),
}))

mockModule(import('@/modules/pool/remote-resources/use-xo-pool-rolling-update-precheck.ts'), () => ({
  useXoPoolRollingUpdatePrecheck:
    useXoPoolRollingUpdatePrecheckMock as unknown as typeof useXoPoolRollingUpdatePrecheck,
}))

mockXoScheduleCollection()

mockXoVmCollection()

mockXoCollections('host')

beforeEach(() => {
  scheduleCollectionMock.reset()
  vmCollectionMock.reset()
  xoCollectionsMock.reset()

  checks.value = [{ id: 'pausedSchedules', result: 'info', objects: [{ type: 'schedule', id: SCHEDULE_ID }] }]
})

function mountStart(props: { restricted?: boolean } = {}) {
  return mount(PoolUpdatesStart, {
    props: { pool: createPool(), isStarting: false, canStart: false, ...props },
    global: createGlobalTestConfig(),
  })
}

function mountObjects() {
  return mountStart().find('.objects')
}

describe('restricted', () => {
  it('restricts the start, without reading nor showing the checks', () => {
    const wrapper = mountStart({ restricted: true })

    expect(getUiButton(wrapper, t('action:start-rolling-update')).props()).toMatchObject({
      restricted: true,
      disabled: false,
    })
    expect(isRemoteResourceEnabled(useXoPoolRollingUpdatePrecheckMock)).toBe(false)
    expect(wrapper.find('.checks').exists()).toBe(false)
  })

  it('reads and shows the checks, with a start which is not restricted, by default', () => {
    const wrapper = mountStart()

    expect(getUiButton(wrapper, t('action:start-rolling-update')).props()).toMatchObject({
      restricted: false,
      disabled: true,
    })
    expect(isRemoteResourceEnabled(useXoPoolRollingUpdatePrecheckMock)).toBe(true)
    expect(wrapper.find('.checks').exists()).toBe(true)
  })
})

describe('schedule of a check', () => {
  it('is named, not shown by its id', () => {
    scheduleCollectionMock.schedules.value = [createSchedule({ id: SCHEDULE_ID, name: 'Nightly' })]

    const objects = mountObjects()

    expect(objects.text()).toBe('Nightly')
  })

  it('links to the backup overview of XO 5', () => {
    scheduleCollectionMock.schedules.value = [createSchedule({ id: SCHEDULE_ID })]

    expect(mountObjects().findComponent(UiLink).attributes('href')).toBe('https://xo5.example.com/#/backup/overview')
  })

  it('is untitled when it has no name', () => {
    scheduleCollectionMock.schedules.value = [createSchedule({ id: SCHEDULE_ID, name: '' })]

    expect(mountObjects().text()).toBe(t('untitled'))
  })

  it('falls back to its id, without link, when the schedule is unknown', () => {
    const objects = mountObjects()

    expect(objects.text()).toBe(SCHEDULE_ID)
    expect(objects.findComponent(UiLink).exists()).toBe(false)
  })
})
