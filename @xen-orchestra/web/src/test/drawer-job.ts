import { overlayMock } from '@/test/mock-overlay.ts'
import { KEEP_OVERLAY_OPEN } from '@core/packages/overlay/symbols.ts'
import { type MaybeRefOrGetter, toValue } from 'vue'

type DrawerOverlay = {
  events: {
    onConfirm: (payload: unknown) => Promise<unknown>
    onCancel: true
  }
}

type DrawerJobCase<TTarget> = {
  // What the job runs on, and how the test name calls it; left out for a job creating its object
  target?: { subject: string; create: () => TTarget }
  // Mounts the composable opening the drawer (the overlay of the mocked `use-overlay.ts`, see `mock-overlay.ts`)
  mount: (target?: TTarget) => void
  // The `run` spy of the job
  run: ReturnType<typeof vi.fn>
  // The target and the payload the job receives
  findJobArgs: () => { target?: unknown; payload: unknown }
  payload: unknown
  // What the job resolves with, when the composable reads it
  result?: unknown
  // The error of a job failing
  errorMessage: string
}

// The `findJobArgs` of a job creating its object: its only argument is the payload, a ref
export function findCreationJobArgs(job: { use: { mock: { calls: unknown[][] } } }) {
  const [payload] = job.use.mock.calls[0] as [MaybeRefOrGetter<unknown>]

  return { payload: toValue(payload) }
}

/**
 * Registers the tests every composable running a job from the drawer it opens shares: the job runs on the target of
 * the composable, if any, has a payload only once the drawer is confirmed, then runs with it and closes the drawer,
 * which stays open when the job fails, and closes when cancelled.
 */
export function itRunsJobFromDrawer<TTarget>({
  target,
  mount,
  run,
  findJobArgs,
  payload,
  result,
  errorMessage,
}: DrawerJobCase<TTarget>) {
  if (target !== undefined) {
    it(`runs on the ${target.subject}`, () => {
      const jobTarget = target.create()
      mount(jobTarget)

      expect(findJobArgs().target).toEqual(jobTarget)
    })
  }

  it('has no payload before the drawer is confirmed', () => {
    mount()

    expect(findJobArgs().payload).toBeUndefined()
  })

  it('closes the drawer when it is cancelled', () => {
    mount()

    expect(overlayMock.getOverlay<DrawerOverlay>().events.onCancel).toBe(true)
  })

  it('runs the job with the confirmed payload, then closes the drawer', async () => {
    run.mockImplementation(async () => {
      expect(findJobArgs().payload).toEqual(payload)

      return result
    })
    mount()

    const response = await overlayMock.getOverlay<DrawerOverlay>().events.onConfirm(payload)

    expect(run).toHaveBeenCalledOnce()
    expect(response).toBeUndefined()
  })

  it('keeps the drawer open when the job fails', async () => {
    run.mockRejectedValue(new Error(errorMessage))
    mount()

    const response = await overlayMock.getOverlay<DrawerOverlay>().events.onConfirm(payload)

    expect(response).toBe(KEEP_OVERLAY_OPEN)
  })
}
