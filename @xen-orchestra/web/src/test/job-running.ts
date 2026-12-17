import { mountComposableWithI18n } from '@/test/mount-composable.ts'
import { reactive } from 'vue'

type RunnableJob = {
  run: () => Promise<unknown>
  isRunning: boolean
  errorMessage: string | undefined
}

/**
 * Starts a job whose request never settles, then expects it running and reporting `message`, its "in progress" error.
 * The test stubs the request beforehand (a pending promise), or relies on the pending `fetch` of `setup.ts`.
 */
export function expectJobRunning(job: RunnableJob, message: string) {
  void job.run()

  expect(job.isRunning).toBe(true)
  expect(job.errorMessage).toBe(message)
}

// Mounts two uses of a job in one app, whose job store they share: `running` to start, `other` to read meanwhile
export function mountConcurrentJobs<TRunning extends object, TOther extends object>(
  useRunning: () => TRunning,
  useOther: () => TOther
) {
  return mountComposableWithI18n(() => ({ running: reactive(useRunning()), other: reactive(useOther()) }))
}
