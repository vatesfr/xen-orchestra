import { type JobResultState } from '@/test/create-job-result.ts'
import { answerPostsWithTask, taskUtilsMock } from '@/test/mock-xo-task-utils.ts'
import { silenceConsoleError } from '@/test/silence-console-error.ts'
import { toNamedRows } from '@core-test/named-rows.ts'

type ValidatedJob = { canRun: boolean; errorMessage: string | undefined }

type CannotRunCase<TJob extends ValidatedJob> = {
  name: string
  // Sets up the case, then mounts the job
  mountJob: () => TJob
  // Or built from the mounted job, e.g. with the `t` a `mountComposableWithI18n` job returns
  errorMessage: string | ((job: TJob) => string)
}

function resolveErrorMessage<TJob>(job: TJob, errorMessage: string | ((job: TJob) => string)) {
  return typeof errorMessage === 'function' ? errorMessage(job) : errorMessage
}

/**
 * Registers one test per case where a job (a mounted `defineJob` composable) cannot run, each expecting its error
 * message.
 */
export function itCannotRun<TJob extends ValidatedJob>(cases: CannotRunCase<TJob>[]) {
  it.each(toNamedRows(cases))('%s', (_, { mountJob, errorMessage }) => {
    const job = mountJob()

    expect(job.canRun).toBe(false)
    expect(job.errorMessage).toBe(resolveErrorMessage(job, errorMessage))
  })
}

type RunnableJob = ValidatedJob & { run: () => Promise<unknown>; isRunning: boolean }

type RunningCase<TJob extends RunnableJob> = CannotRunCase<TJob> & {
  // The mocked request the job sends, kept pending; without it, the pending `fetch` of `setup.ts` keeps the job running
  request?: { mockReturnValue: (value: Promise<never>) => unknown }
}

/**
 * Registers one test per case where a job (a mounted `defineJob` composable) is started and never settles, each
 * expecting it running with its "in progress" error message.
 */
export function itReportsRunning<TJob extends RunnableJob>(cases: RunningCase<TJob>[]) {
  it.each(toNamedRows(cases))('%s', (_, { request, mountJob, errorMessage }) => {
    request?.mockReturnValue(new Promise(() => {}))
    const job = mountJob()

    void job.run()

    expect(job.isRunning).toBe(true)
    expect(job.errorMessage).toBe(resolveErrorMessage(job, errorMessage))
  })
}

type CanRunCase = {
  name: string
  // Sets up the case, then mounts the job
  mountJob: () => ValidatedJob
}

// Registers one test per case where a job (a mounted `defineJob` composable) can run, without error message
export function itCanRun(cases: CanRunCase[]) {
  it.each(toNamedRows(cases))('%s', (_, { mountJob }) => {
    const job = mountJob()

    expect(job.canRun).toBe(true)
    expect(job.errorMessage).toBeUndefined()
  })
}

type RequestErrorCase = {
  // The mocked request the job sends, made to fail
  request: { mockRejectedValue: (error: Error) => unknown }
  errorMessage: string
  // Runs the job
  run: () => Promise<unknown>
  // More expectations once the job has rejected
  expectAfter?: () => void
}

// Registers the test of a job rejecting with the error of its request
export function itRejectsWithRequestError(name: string, { request, errorMessage, run, expectAfter }: RequestErrorCase) {
  it(name, async () => {
    const error = new Error(errorMessage)
    request.mockRejectedValue(error)

    await expect(run()).rejects.toBe(error)
    expectAfter?.()
  })
}

type RejectionCase = {
  name: string
  // The message the job rejects with
  errorMessage: string
  // Runs the job
  run: () => Promise<unknown>
}

/**
 * Registers one test per case where a job rejects with its error message before sending its request (the mocked
 * `request`), e.g. when it cannot run.
 */
export function itRejectsWithoutRequest(request: { mock: { calls: unknown[][] } }, cases: RejectionCase[]) {
  it.each(toNamedRows(cases))('%s', async (_, { errorMessage, run }) => {
    await expect(run()).rejects.toThrow(errorMessage)
    expect(request).not.toHaveBeenCalled()
  })
}

type EachResultCase = {
  // What the job runs on, in the test name
  subject: string
  // The request run for each target, failing for the first one
  request: { mockRejectedValueOnce: (error: Error) => unknown }
  errorMessage: string
  // Runs the job on two targets
  run: () => Promise<unknown>
  // What the request answers for the second target
  fulfilledValue?: unknown
  // More expectations once the job has run
  expectAfter?: () => void
}

/**
 * Registers the test every job running a request per target shares: the results of all the targets, without stopping
 * at the first failure.
 */
export function itReportsEachResult({
  subject,
  request,
  errorMessage,
  run,
  fulfilledValue,
  expectAfter,
}: EachResultCase) {
  it(`reports each ${subject} result, without stopping at the first failure`, async () => {
    silenceConsoleError()
    const error = new Error(errorMessage)
    request.mockRejectedValueOnce(error)

    const results = await run()

    expect(results).toEqual([
      { status: 'rejected', reason: error },
      { status: 'fulfilled', value: fulfilledValue },
    ])
    expectAfter?.()
  })
}

type JobStateNames = Partial<Record<keyof typeof RUNNING_JOB_STATE, string>>

type JobStateCase = {
  // The `createJobStub` of the job the composable wraps
  job: { setState: (state: JobResultState) => void }
  // Mounts the composable, returning what it returns
  mount: () => object
  // The names under which the composable exposes the job state, only those it exposes (see
  // `getJobComposableStateNames`); the job's own names by default
  stateNames?: JobStateNames
}

const RUNNING_JOB_STATE = { canRun: false, isRunning: true, errorMessage: 'In progress' }

/**
 * Registers the test of a composable wrapping a job (a `createJobStub`): it exposes whether the job can run, is
 * running, and why it cannot run, under `stateNames`.
 */
export function itExposesJobState(
  name: string,
  { job, mount, stateNames = { canRun: 'canRun', isRunning: 'isRunning', errorMessage: 'errorMessage' } }: JobStateCase
) {
  it(name, () => {
    job.setState(RUNNING_JOB_STATE)

    const result = mount() as Record<string, unknown>
    const entries = Object.entries(stateNames) as [keyof typeof RUNNING_JOB_STATE, string][]

    expect(Object.fromEntries(entries.map(([state, stateName]) => [state, result[stateName]]))).toEqual(
      Object.fromEntries(entries.map(([state]) => [state, RUNNING_JOB_STATE[state]]))
    )
  })
}

type MockedPost = Parameters<typeof answerPostsWithTask>[0] & { mock: { calls: unknown[][] } }

// Each post sent once, in order, and the task `answerPostsWithTask` answered it with monitored
function expectTaskPerPost(post: MockedPost, calls: [url: string, ...body: unknown[]][]) {
  expect(post.mock.calls).toEqual(calls)
  expect(taskUtilsMock.monitorTask.mock.calls).toEqual(calls.map(([url]) => [`task-of-${url}`]))
}

type TaskCase = {
  name: string
  // The URL the job posts to, and the body it posts, if any
  url: string
  body?: unknown
  // Runs the job
  run: () => Promise<unknown>
  // More expectations once the job has run
  expectAfter?: () => void
}

/**
 * Registers one test per case where a job posts one request and waits for its task (the mocked `monitorTask` of
 * `mock-xo-task-utils.ts`). The test file makes `post` answer with a task (`answerPostsWithTask`).
 */
export function itMonitorsTask(post: MockedPost, cases: TaskCase[]) {
  it.each(toNamedRows(cases))('%s', async (_, { url, body, run, expectAfter }) => {
    await run()

    expectTaskPerPost(post, [body === undefined ? [url] : [url, body]])
    expectAfter?.()
  })
}

type TaskPerTargetCase = Omit<EachResultCase, 'request'> & {
  // What the job does to every target, the name of the test of its requests
  name: string
  // The mocked `fetchPost`, made to answer with a task (`answerPostsWithTask`) before each test
  post: MockedPost
  // The two targets `run` runs the job on, and the action posted on each, at `<collection>/<id>/actions/<action>`
  targets: [{ id: string }, { id: string }]
  collection: string
  action: string
}

/**
 * Registers the tests every job posting an action per target and waiting for its task (the mocked `monitorTask` of
 * `mock-xo-task-utils.ts`) shares: one request and one monitored task per target, then {@link itReportsEachResult}.
 */
export function itMonitorsTaskPerTarget({ name, post, targets, collection, action, ...eachResult }: TaskPerTargetCase) {
  const urls = targets.map(target => `${collection}/${target.id}/actions/${action}`)

  beforeEach(() => {
    answerPostsWithTask(post)
  })

  it(name, async () => {
    await eachResult.run()

    expectTaskPerPost(
      post,
      urls.map(url => [url])
    )
  })

  itReportsEachResult({ ...eachResult, request: taskUtilsMock.monitorTask })
}
