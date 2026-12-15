import { usePoolRollingUpdateRecovery } from '@/modules/pool/composables/use-pool-rolling-update-recovery.composable.ts'
import { type FrontXoPool, poolFields } from '@/modules/pool/remote-resources/use-xo-pool-collection.ts'
import { useXoPoolMissingPatchesCollection } from '@/modules/pool/remote-resources/use-xo-pool-missing-patches-collection.ts'
import { useXoPoolTasksCollection } from '@/modules/pool/remote-resources/use-xo-pool-tasks-collection.ts'
import { getRollingUpdatePageState, isRollingUpdateLive } from '@/modules/pool/utils/rolling-update.util.ts'
import { useXoTasksConversion } from '@/modules/task/composables/xo-tasks-conversion.composable.ts'
import { useCurrentUserPrivileges } from '@/modules/user/composables/use-current-user-privileges.composable.ts'
import { toComputed } from '@core/utils/to-computed.util.ts'
import { computed, type MaybeRefOrGetter, ref, watch } from 'vue'

export type RollingUpdateActionRunner = (action: () => Promise<unknown>) => Promise<void>

export function usePoolRollingUpdateState(rawPool: MaybeRefOrGetter<FrontXoPool>) {
  const pool = toComputed(rawPool)

  const { maybeCan } = useCurrentUserPrivileges()

  const isRollingUpdateRestricted = computed(
    () => !maybeCan({ resource: 'pool', action: 'rolling-update', objects: pool.value, knownFields: poolFields })
  )

  const { recovery, isRecoveryReady, hasRecoveryError, reloadRecovery } = usePoolRollingUpdateRecovery(
    () => pool.value.id,
    () => !isRollingUpdateRestricted.value
  )

  const { getTaskById, sortedTasks } = useXoPoolTasksCollection({}, () => pool.value.id)

  const { poolMissingPatches, reloadPoolMissingPatches } = useXoPoolMissingPatchesCollection({}, () => pool.value.id)

  // Whether a run which succeeded was closed in this session: the pool is up to date, until another run shows up
  const hasSucceeded = ref(false)

  // Whether the missing patches are reloaded after a run closed itself: until then, the list holds the patches it installed
  const isCheckingPatches = ref(false)

  // Why the last action was refused or failed, when the record does not tell it
  const actionError = ref<string>()

  const state = computed(() => getRollingUpdatePageState(recovery.value, hasSucceeded.value))

  const run = computed(() =>
    recovery.value === undefined || recovery.value.status === 'blocked' ? undefined : recovery.value
  )

  const runState = computed(() =>
    state.value === 'running' || state.value === 'interrupted' || state.value === 'review' ? state.value : undefined
  )

  const rawTasks = computed(() => {
    const taskId = run.value?.taskId

    const rawTask = taskId === undefined ? undefined : getTaskById(taskId)

    return rawTask === undefined ? [] : [rawTask]
  })

  const { convertedTasks } = useXoTasksConversion(rawTasks)

  const task = computed(() => convertedTasks.value[0])

  // The record moves when a task of the pool starts or ends
  watch(
    () => sortedTasks.value.map(({ id, status }) => `${id}:${status}`).join(),
    () => reloadRecovery()
  )

  watch(
    () => pool.value.id,
    () => {
      hasSucceeded.value = false
      actionError.value = undefined
    }
  )

  watch(recovery, async (newRecovery, oldRecovery) => {
    if (newRecovery !== undefined) {
      hasSucceeded.value = false

      return
    }

    if (oldRecovery === undefined || !isRecoveryReady.value) {
      return
    }

    // Not polled: the patches the run installed leave the list, and the counter of the tab, here
    if (!isRollingUpdateLive(oldRecovery)) {
      hasSucceeded.value = oldRecovery.status === 'succeeded'

      void reloadPoolMissingPatches()

      return
    }

    // A run which succeeds with nothing to review closes itself: its record goes away while it was live
    const poolId = pool.value.id

    isCheckingPatches.value = true

    try {
      await reloadPoolMissingPatches()
    } finally {
      isCheckingPatches.value = false
    }

    if (poolId === pool.value.id && recovery.value === undefined) {
      hasSucceeded.value = poolMissingPatches.value.length === 0
    }
  })

  // A failed action leaves its trace in the record: reload it whatever the outcome
  async function runAndReload(action: () => Promise<unknown>) {
    actionError.value = undefined

    try {
      await action()
    } catch (error) {
      console.error(error)
      actionError.value = error instanceof Error ? error.message : String(error)
    } finally {
      await reloadRecovery()
    }
  }

  return {
    recovery,
    run,
    state,
    runState,
    task,
    isRecoveryReady,
    hasRecoveryError,
    isCheckingPatches,
    actionError,
    isRollingUpdateRestricted,
    runAndReload,
  }
}
