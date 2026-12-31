import type { MissingPatch } from '@/modules/host/remote-resources/use-xo-host-missing-patches-collection.ts'
import { usePoolRollingUpdateStart } from '@/modules/pool/composables/use-pool-rolling-update-start.composable.ts'
import type { useXoPoolMissingPatchesCollection } from '@/modules/pool/remote-resources/use-xo-pool-missing-patches-collection.ts'
import type { useXoPoolRollingUpdatePrecheck } from '@/modules/pool/remote-resources/use-xo-pool-rolling-update-precheck.ts'
import { createPool } from '@/test/create-pool.ts'
import { mockOverlay, overlayMock } from '@/test/mock-overlay.ts'
import { mountComposable } from '@/test/mount-composable.ts'
import { mockModule } from '@/test/spy-on-module.ts'
import type { PoolRollingUpdatePrecheck } from '@vates/types'
import { ref } from 'vue'

const START_MODAL = 0

const CANNOT_START_MODAL = 1

const LIFTABLE_CHECK: PoolRollingUpdatePrecheck = {
  id: 'pinnedVms',
  result: 'blocking',
  liftedBy: 'shutdownPinnedVms',
  objects: [],
}

const UNLIFTABLE_CHECK: PoolRollingUpdatePrecheck = { id: 'license', result: 'blocking', objects: [] }

const checks = ref<PoolRollingUpdatePrecheck[]>([])

const isPrecheckReady = ref(true)

const hasPrecheckError = ref(false)

const poolMissingPatches = ref<MissingPatch[]>([])

const arePoolMissingPatchesReady = ref(true)

const hasPoolMissingPatchesError = ref(false)

mockModule(import('@/modules/pool/remote-resources/use-xo-pool-rolling-update-precheck.ts'), () => ({
  useXoPoolRollingUpdatePrecheck: (() => ({
    checks,
    isPrecheckReady,
    hasPrecheckError,
  })) as unknown as typeof useXoPoolRollingUpdatePrecheck,
}))

mockModule(import('@/modules/pool/remote-resources/use-xo-pool-missing-patches-collection.ts'), () => ({
  useXoPoolMissingPatchesCollection: (() => ({
    poolMissingPatches,
    arePoolMissingPatchesReady,
    hasPoolMissingPatchesError,
  })) as unknown as typeof useXoPoolMissingPatchesCollection,
}))

mockOverlay()

beforeEach(() => {
  overlayMock.reset()

  checks.value = [LIFTABLE_CHECK]
  isPrecheckReady.value = true
  hasPrecheckError.value = false
  poolMissingPatches.value = [{ name: 'xapi', version: '25.6.0' }]
  arePoolMissingPatchesReady.value = true
  hasPoolMissingPatchesError.value = false
})

function mountStart() {
  return mountComposable(() => usePoolRollingUpdateStart(createPool(), true, vi.fn())).wrapper.vm
}

describe('startRollingUpdate', () => {
  it('opens the start dialog when every blocking check is lifted by an option', () => {
    mountStart().startRollingUpdate()

    expect(overlayMock.getOverlay(CANNOT_START_MODAL).open).not.toHaveBeenCalled()
    expect(overlayMock.getOverlay(START_MODAL).open).toHaveBeenCalledWith({ props: { checks: [LIFTABLE_CHECK] } })
  })

  it('lists the blocking checks that no option lifts, without the start dialog', () => {
    checks.value = [LIFTABLE_CHECK, UNLIFTABLE_CHECK]

    mountStart().startRollingUpdate()

    expect(overlayMock.getOverlay(START_MODAL).open).not.toHaveBeenCalled()
    expect(overlayMock.getOverlay(CANNOT_START_MODAL).open).toHaveBeenCalledWith({
      props: { pool: createPool(), blockingChecks: [UNLIFTABLE_CHECK] },
    })
  })
})

describe('canStartRollingUpdate', () => {
  it('can start, even with a blocking check that no option lifts: its click explains it', () => {
    checks.value = [UNLIFTABLE_CHECK]

    expect(mountStart().canStartRollingUpdate).toBe(true)
  })

  it.each([
    { reason: 'while the checks run', setUp: () => (isPrecheckReady.value = false) },
    { reason: 'when the checks failed', setUp: () => (hasPrecheckError.value = true) },
    { reason: 'while the missing patches are listed', setUp: () => (arePoolMissingPatchesReady.value = false) },
    { reason: 'when the missing patches could not be listed', setUp: () => (hasPoolMissingPatchesError.value = true) },
    { reason: 'without missing patch', setUp: () => (poolMissingPatches.value = []) },
  ])('cannot start $reason', ({ setUp }) => {
    setUp()

    expect(mountStart().canStartRollingUpdate).toBe(false)
  })
})
