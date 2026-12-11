import type {
  FrontXoSchedule,
  useXoScheduleCollection as realUseXoScheduleCollection,
} from '@/modules/schedule/remote-resources/use-xo-schedule-collection.ts'
import { createMockCollection } from '@/test/find-by-id.ts'
import { groupBy } from '@/test/group-by.ts'
import { mockModule } from '@/test/spy-on-module.ts'
import { computed, ref } from 'vue'

// Shared state of the mocked schedule collection: a test sets the schedules it needs, reset it in `beforeEach`
export const scheduleCollectionMock = {
  schedules: ref<FrontXoSchedule[]>([]),
  areSchedulesReady: ref(true),
  hasScheduleFetchError: ref(false),
  reset() {
    this.schedules.value = []
    this.areSchedulesReady.value = true
    this.hasScheduleFetchError.value = false
  },
}

// Mocked with `mockXoScheduleCollection()`: As in the real collection, `schedulesByJobId` groups the schedules by their `jobId`
export const useXoScheduleCollection = (() => ({
  ...createMockCollection(
    'Schedule',
    'Schedules',
    scheduleCollectionMock.schedules,
    scheduleCollectionMock.areSchedulesReady
  ),
  hasScheduleFetchError: scheduleCollectionMock.hasScheduleFetchError,
  schedulesByJobId: computed(() => groupBy(scheduleCollectionMock.schedules.value, schedule => schedule.jobId)),
})) as unknown as typeof realUseXoScheduleCollection

// Replaces the module in every test of the file: call it at the top level of the test file
export function mockXoScheduleCollection() {
  mockModule(
    import('@/modules/schedule/remote-resources/use-xo-schedule-collection.ts'),
    () => import('@/test/mock-xo-schedule-collection.ts')
  )
}
