import type { FrontXoSchedule } from '@/modules/schedule/remote-resources/use-xo-schedule-collection.ts'
import { defineCollectionMock } from '@/test/define-collection-mock.ts'
import { computedGroupBy } from '@/test/group-by.ts'

// As in the real collection, `schedulesByJobId` groups the schedules by their `jobId`
const scheduleCollection = defineCollectionMock(
  () => import('@/modules/schedule/remote-resources/use-xo-schedule-collection.ts'),
  'useXoScheduleCollection',
  {
    singular: 'Schedule',
    plural: 'Schedules',
    state: () => ({ schedules: [] as FrontXoSchedule[] }),
    extra: ({ schedules }) => ({
      schedulesByJobId: computedGroupBy(schedules, schedule => schedule.jobId),
    }),
  }
)

// Shared state of the mocked schedule collection: a test sets the schedules it needs
export const scheduleCollectionMock = scheduleCollection.state

// Replaces the module in every test of the file: call it at the top level of the test file
export const mockXoScheduleCollection = scheduleCollection.mock
