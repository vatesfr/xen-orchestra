import type { JobIdentity } from '@core/packages/job/define-job-arg.ts'
import { toArray } from '@core/utils/to-array.utils.ts'
import { useEventListener } from '@vueuse/core'
import { defineStore } from 'pinia'
import { computed, shallowReactive } from 'vue'

export const useJobStore = defineStore('job', () => {
  const runningJobs = shallowReactive(
    new Map<symbol, { jobId: symbol; identities: JobIdentity[][]; warnBeforeUnload: boolean }>()
  )

  const shouldWarnBeforeUnload = computed(() =>
    Array.from(runningJobs.values()).some(runningJob => runningJob.warnBeforeUnload)
  )

  useEventListener(window, 'beforeunload', (event: BeforeUnloadEvent) => {
    if (shouldWarnBeforeUnload.value) {
      event.preventDefault()
    }
  })

  function start(id: symbol, identities: JobIdentity[][], { warnBeforeUnload }: { warnBeforeUnload: boolean }) {
    const runId = Symbol(`Job run ID`)

    runningJobs.set(runId, {
      jobId: id,
      identities,
      warnBeforeUnload,
    })

    return runId
  }

  function stop(runId: symbol) {
    runningJobs.delete(runId)
  }

  function isRunning(id: symbol, identitiesToCheck: JobIdentity[][]) {
    return Array.from(runningJobs.values()).some(runningJob => {
      if (runningJob.jobId !== id) {
        return false
      }

      return (
        identitiesToCheck.length === 0 ||
        identitiesToCheck.every((identityToCheck, index) =>
          toArray(identityToCheck).some(identity => runningJob.identities[index]?.includes(identity))
        )
      )
    })
  }

  return {
    start,
    stop,
    isRunning,
  }
})
