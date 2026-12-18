import { xoServerIdsArg } from '@/modules/server/jobs/xo-server-args.job.ts'
import { serverFields, useXoServerCollection } from '@/modules/server/remote-resources/use-xo-server-collection.ts'
import { useJobPrivilegeRequirement } from '@/shared/composables/job-privilege-requirement.composable.ts'
import { fetchDelete } from '@/shared/utils/fetch.util.ts'
import { defineJob, JobError, JobRunningError } from '@core/packages/job'

export const useXoServerForgetJob = defineJob('server.remove', [xoServerIdsArg], () => {
  const { getServersByIds } = useXoServerCollection()
  const { requirePrivilege } = useJobPrivilegeRequirement()

  return {
    run(serverIds) {
      return Promise.allSettled(serverIds.map(async serverId => fetchDelete(`servers/${serverId.value}`)))
    },
    validate(isRunning, serverIds) {
      if (isRunning) {
        throw new JobRunningError('server connect already running')
      }

      if (serverIds.length === 0 || serverIds.some(id => id.value === '')) {
        throw new JobError('server ids are required')
      }

      const servers = getServersByIds(serverIds.map(serverId => serverId.value))

      requirePrivilege({ resource: 'server', action: 'delete', objects: servers, knownFields: serverFields })
    },
  }
})
