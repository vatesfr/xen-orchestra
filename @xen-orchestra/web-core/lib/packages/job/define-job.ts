import type { JobArg, JobIdentity } from '@core/packages/job/define-job-arg.ts'
import { JobError, JobRestrictedError, JobRunningError } from '@core/packages/job/job-error.ts'
import { useJobStore } from '@core/packages/job/use-job-store.ts'
import type { MaybeArray } from '@core/types/utility.type.ts'
import { toArray as convertToArray } from '@core/utils/to-array.utils.ts'
import { computed, type ComputedRef, type MaybeRefOrGetter, toValue } from 'vue'

export type JobRunArgs<TJobArgs> = TJobArgs extends [infer TJobArg, ...infer TRest]
  ? TJobArg extends JobArg<infer TType, infer TToArray>
    ? [TToArray extends true ? TType[] : TType, ...JobRunArgs<TRest>]
    : []
  : []

export type JobValidateArgs<TJobArgs> = TJobArgs extends [infer TJobArg, ...infer TRest]
  ? TJobArg extends JobArg<infer TType, infer TToArray>
    ? [TToArray extends true ? TType[] : TType | undefined, ...JobValidateArgs<TRest>]
    : []
  : []

export type JobUseArgs<TJobArgs> = TJobArgs extends [infer TJobArg, ...infer TRest]
  ? TJobArg extends JobArg<infer TType, infer TToArray>
    ? [
        TToArray extends true ? MaybeRefOrGetter<MaybeArray<TType | undefined>> : MaybeRefOrGetter<TType | undefined>,
        ...JobUseArgs<TRest>,
      ]
    : []
  : []

export type JobSetup<TJobArgs extends JobArg[], TRunResult> = () => {
  run: (...args: JobRunArgs<TJobArgs>) => TRunResult
  validate: (isRunning: boolean, ...args: JobValidateArgs<TJobArgs>) => void
}

export type DetachedJobRunOptions<TRunResult> = {
  detached: true
  onSuccess?: (result: Awaited<TRunResult>) => unknown
}

export type AttachedJobRunOptions = {
  detached?: false
}

export type DefineJobOptions = {
  warnBeforeUnload?: boolean
}

export type Job<TRunResult> = {
  run: {
    (options: DetachedJobRunOptions<TRunResult>): void
    (options?: AttachedJobRunOptions): Promise<TRunResult>
  }
  canRun: ComputedRef<boolean>
  error: ComputedRef<JobError | undefined>
  errorMessage: ComputedRef<string | undefined>
  isRunning: ComputedRef<boolean>
  isRestricted: ComputedRef<boolean>
}

export function defineJob<const TJobArgs extends JobArg[], TRunResult>(
  name: string,
  jobArgs: TJobArgs,
  setup: JobSetup<TJobArgs, TRunResult>,
  { warnBeforeUnload = false }: DefineJobOptions = {}
) {
  const jobId = Symbol('jobId')

  return (...useArgs: JobUseArgs<TJobArgs>) => {
    const config = setup()
    const jobStore = useJobStore()

    const args = computed(() =>
      useArgs.map((useArg, index) => {
        if (jobArgs[index].toArray) {
          return convertToArray(toValue(useArg))
        }

        return toValue(useArg)
      })
    )

    const identities = computed<JobIdentity[][]>(() =>
      args.value.map<JobIdentity[]>((arg, index) => {
        const { toArray, identify } = jobArgs[index]

        if (identify === false || arg === undefined) {
          return [undefined]
        }

        if (identify === true) {
          return convertToArray(arg)
        }

        if (toArray) {
          return arg.map(identify)
        }

        return [identify(arg)]
      })
    )

    function validate() {
      config.validate(jobStore.isRunning(jobId, identities.value), ...(args.value as JobValidateArgs<TJobArgs>))
    }

    const error = computed(() => {
      try {
        validate()

        return undefined
      } catch (error) {
        if (error instanceof JobError) {
          error.args = args.value
          error.jobName = error.jobName ?? name

          return error
        }

        return new JobError('Unknown job error', name, args.value, error)
      }
    })

    const isRunning = computed(() => error.value instanceof JobRunningError)

    const isRestricted = computed(() => error.value instanceof JobRestrictedError)

    const errorMessage = computed(() => error.value?.message)

    const canRun = computed(() => error.value === undefined)

    async function execute() {
      validate()

      const runId = jobStore.start(jobId, identities.value, warnBeforeUnload)

      try {
        return await config.run(...(args.value as JobRunArgs<TJobArgs>))
      } finally {
        jobStore.stop(runId)
      }
    }

    function run(options: DetachedJobRunOptions<TRunResult>): void
    function run(options?: AttachedJobRunOptions): Promise<TRunResult>
    function run(options: DetachedJobRunOptions<TRunResult> | AttachedJobRunOptions = {}) {
      if (options.detached !== true) {
        return execute()
      }

      void execute().then(
        result => options.onSuccess?.(result as Awaited<TRunResult>),
        error => console.error(`Job "${name}" failed:`, error)
      )
    }

    return {
      run,
      canRun,
      error,
      errorMessage,
      isRunning,
      isRestricted,
    } satisfies Job<TRunResult>
  }
}
