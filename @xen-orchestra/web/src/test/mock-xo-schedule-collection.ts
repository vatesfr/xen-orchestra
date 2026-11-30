import type { FrontXoSchedule } from '@/modules/schedule/remote-resources/use-xo-schedule-collection.ts'
import { defineCollectionMock } from '@/test/define-collection-mock.ts'
import { computedGroupBy } from '@/test/group-by.ts'

// As in the real collection, `schedulesByJobId` groups the schedules by their `jobId`
export const { state: scheduleCollectionMock, mock: mockXoScheduleCollection } = defineCollectionMock(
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
