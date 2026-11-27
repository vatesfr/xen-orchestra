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
} & (
  | {
      detached?: undefined
      // What the job resolves with, when the composable reads it
      result?: unknown
      // What the job resolves with when it reports a failure, and how the test name says it, for a composable keeping
      // its drawer open then
      rejectedResult?: { value: unknown; wording: string }
      // The error of a job failing
      errorMessage: string
    }
  | {
      // For a composable running the job in the background, closing the drawer at once
      detached: {
        // What the composable logs, with the reason, when the job reports a failure to its `onSuccess` callback, and
        // how the test name says it; left out for a composable not reading the result of the job
        loggedFailure?: { wording: string; message: string; reason: Error }
      }
    }
)

/**
 * Registers the tests every composable running a job from the drawer it opens shares: the job runs on the target of
 * the composable, if any, has a payload only once the drawer is confirmed, then runs with it and closes the drawer,
 * which stays open when the job fails (or, for a job run in the background, `detached`, closes at once and logs the
 * failure), and closes when cancelled.
 */
export function itRunsJobFromDrawer<TTarget>(drawerJobCase: DrawerJobCase<TTarget>) {
  const { target, mount, job, payload } = drawerJobCase
  const { run } = job

  // A job creating its object is only given the payload
  function findArgs() {
    const args = findJobArgs(job)
    const [jobTarget, jobPayload] = target !== undefined ? args : [undefined, ...args]

    return { target: jobTarget, payload: jobPayload }
  }

  function confirmDrawer() {
    return overlayMock.getOverlay<DrawerOverlay>().events.onConfirm(payload)
  }

  if (target !== undefined) {
    it(`runs on the ${target.subject}`, () => {
      const jobTarget = target.create()
      mount(jobTarget)

      expect(findArgs().target).toEqual(jobTarget)
    })
  }

  it('has no payload before the drawer is confirmed', () => {
    mount()

    expect(findArgs().payload).toBeUndefined()
  })

  itClosesDrawerOnCancel(mount)

  if (drawerJobCase.detached !== undefined) {
    const { loggedFailure } = drawerJobCase.detached
    const runOptions =
      loggedFailure !== undefined ? { detached: true, onSuccess: expect.any(Function) } : { detached: true }

    it('runs the job in the background with the confirmed payload, and closes the drawer', () => {
      run.mockImplementation(() => {
        expect(findArgs().payload).toEqual(payload)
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

    return
  }

  const { result, rejectedResult, errorMessage } = drawerJobCase

  it('runs the job with the confirmed payload, then closes the drawer', async () => {
    run.mockImplementation(async () => {
      expect(findArgs().payload).toEqual(payload)

      return result
    })
    mount()

    const response = await confirmDrawer()

    expect(run).toHaveBeenCalledOnce()
    expect(response).toBeUndefined()
  })

  it('keeps the drawer open when the job fails', async () => {
    run.mockRejectedValue(new Error(errorMessage))
    mount()

    const response = await confirmDrawer()

    expect(response).toBe(KEEP_OVERLAY_OPEN)
  })

  if (rejectedResult !== undefined) {
    it(`keeps the drawer open when ${rejectedResult.wording}`, async () => {
      run.mockResolvedValue(rejectedResult.value)
      mount()

      const response = await confirmDrawer()

      expect(response).toBe(KEEP_OVERLAY_OPEN)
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
      expect(overlay.open.mock.lastCall?.[0].props).toEqual(props)
    }
  })
}
