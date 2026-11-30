import { findJobArgs, type JobStubCalls } from '@/test/create-job-result.ts'
import { overlayMock } from '@/test/mock-overlay.ts'
import { silenceConsoleError } from '@/test/silence-console-error.ts'
import { KEEP_OVERLAY_OPEN } from '@core/packages/overlay/symbols.ts'
import type { Component } from 'vue'

type DrawerOverlay = {
  events: {
    onConfirm: (payload: unknown) => unknown
    onCancel: true
  }
}

type DrawerJobCase<TTarget> = {
  // What the job runs on, and how the test name calls it; left out for a job creating its object
  target?: { subject: string; create: () => TTarget }
  // Mounts the composable opening the drawer (the overlay of the mocked `use-overlay.ts`, see `mock-overlay.ts`)
  mount: (target?: TTarget) => void
  // The `createJobStub` of the job, given the target (if any) then the payload, both as refs
  job: JobStubCalls & { run: ReturnType<typeof vi.fn> }
  payload: unknown
}

// Registers the tests both kinds of drawer job share, and returns how a test confirms the drawer and reads the payload
function itRunsOnConfirmedPayload<TTarget>({ target, mount, job, payload }: DrawerJobCase<TTarget>) {
  // A job creating its object is only given the payload
  function findPayload() {
    const args = findJobArgs(job)

    return target !== undefined ? args[1] : args[0]
  }

  if (target !== undefined) {
    it(`runs on the ${target.subject}`, () => {
      const jobTarget = target.create()
      mount(jobTarget)

      expect(findJobArgs(job)[0]).toEqual(jobTarget)
    })
  }

  it('has no payload before the drawer is confirmed', () => {
    mount()

    expect(findPayload()).toBeUndefined()
  })

  itClosesDrawerOnCancel(mount)

  return {
    findPayload,
    confirmDrawer: () => overlayMock.getOverlay<DrawerOverlay>().events.onConfirm(payload),
  }
}

/**
 * Registers the tests every composable running a job from the drawer it opens shares: the job runs on the target of
 * the composable, if any, has a payload only once the drawer is confirmed, then runs with it and closes the drawer,
 * which stays open when the job fails (or, with `rejectedResult`, resolves with a failure), and closes when cancelled.
 */
export function itRunsJobFromDrawer<TTarget>(
  drawerJobCase: DrawerJobCase<TTarget> & {
    // What the job resolves with, when the composable reads it
    result?: unknown
    // What the job resolves with when it reports a failure, and how the test name says it, for a composable keeping its
    // drawer open then
    rejectedResult?: { value: unknown; wording: string }
    // The error of a job failing
    errorMessage: string
  }
) {
  const { mount, job, payload, result, rejectedResult, errorMessage } = drawerJobCase
  const { run } = job
  const { findPayload, confirmDrawer } = itRunsOnConfirmedPayload(drawerJobCase)

  it('runs the job with the confirmed payload, then closes the drawer', async () => {
    run.mockImplementation(async () => {
      expect(findPayload()).toEqual(payload)

      return result
    })
    mount()

    const response = await confirmDrawer()

    expect(run).toHaveBeenCalledOnce()
    expect(response).toBeUndefined()
  })

  it('keeps the drawer open when the job fails', async () => {
    silenceConsoleError()
    run.mockRejectedValue(new Error(errorMessage))
    mount()

    const response = await confirmDrawer()

    expect(response).toBe(KEEP_OVERLAY_OPEN)
  })

  if (rejectedResult !== undefined) {
    it(`keeps the drawer open when ${rejectedResult.wording}`, async () => {
      silenceConsoleError()
      run.mockResolvedValue(rejectedResult.value)
      mount()

      const response = await confirmDrawer()

      expect(response).toBe(KEEP_OVERLAY_OPEN)
    })
  }
}

/**
 * Registers the tests every composable running a job in the background from the drawer it opens shares: the job runs
 * on the target of the composable, if any, has a payload only once the drawer is confirmed, then runs with it while the
 * drawer closes at once, and logs the failure the job reports with `loggedFailure`; the drawer closes when cancelled.
 */
export function itRunsDetachedJobFromDrawer<TTarget>(
  drawerJobCase: DrawerJobCase<TTarget> & {
    // What the composable logs, with the reason, when the job reports a failure to its `onSuccess` callback, and how
    // the test name says it; left out for a composable not reading the result of the job
    loggedFailure?: { wording: string; message: string; reason: Error }
  }
) {
  const { mount, job, payload, loggedFailure } = drawerJobCase
  const { run } = job
  const { findPayload, confirmDrawer } = itRunsOnConfirmedPayload(drawerJobCase)
  const runOptions =
    loggedFailure !== undefined ? { detached: true, onSuccess: expect.any(Function) } : { detached: true }

  it('runs the job in the background with the confirmed payload, and closes the drawer', () => {
    run.mockImplementation(() => {
      expect(findPayload()).toEqual(payload)
    })
    mount()

    const response = confirmDrawer()

    expect(run).toHaveBeenCalledExactlyOnceWith(runOptions)
    expect(response).toBeUndefined()
  })

  if (loggedFailure !== undefined) {
    it(`logs the failure when ${loggedFailure.wording}`, () => {
      const consoleError = silenceConsoleError()
      run.mockImplementation(({ onSuccess }: { onSuccess: (results: PromiseSettledResult<unknown>[]) => void }) => {
        onSuccess([{ status: 'rejected', reason: loggedFailure.reason }])
      })
      mount()

      confirmDrawer()

      expect(consoleError).toHaveBeenCalledWith(loggedFailure.message, loggedFailure.reason)
    })
  }
}

/**
 * Registers the test of a composable closing the drawer it opens (the overlay of the mocked `use-overlay.ts`) when it is
 * cancelled: `mount` mounts the composable.
 */
export function itClosesDrawerOnCancel(mount: () => void) {
  it('closes the drawer when it is cancelled', () => {
    mount()

    expect(overlayMock.getOverlay<DrawerOverlay>().events.onCancel).toBe(true)
  })
}

type LazyDrawer = () => Promise<{ default: Component }>

type OpenedDrawer = { component: Component | LazyDrawer; open: ReturnType<typeof vi.fn> }

/**
 * Registers the test of a composable opening its drawer (the overlay of the mocked `use-overlay.ts`): `open` mounts the
 * composable and opens it; the overlay shows `drawer`, if given, opened with `props`, or opened once when `props` is
 * left out.
 */
export function itOpensDrawer(
  name: string,
  { open, drawer, props }: { open: () => void; drawer?: Component; props?: object }
) {
  it(name, async () => {
    open()

    const overlay = overlayMock.getOverlay<OpenedDrawer>()

    if (drawer !== undefined) {
      // A composable given its drawer passes the component itself, the others a lazy import of it
      const shownDrawer =
        overlay.component === drawer ? overlay.component : (await (overlay.component as LazyDrawer)()).default

      expect(shownDrawer).toBe(drawer)
    }

    if (props === undefined) {
      expect(overlay.open).toHaveBeenCalledOnce()
    } else {
      expect(overlay.open).toHaveBeenCalledWith({ props })
    }
  })
}
