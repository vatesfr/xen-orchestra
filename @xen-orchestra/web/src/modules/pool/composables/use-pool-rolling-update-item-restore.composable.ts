import type { RollingUpdateActionRunner } from '@/modules/pool/composables/use-pool-rolling-update-state.composable.ts'
import { useXoPoolRestoreRollingUpdateItemJob } from '@/modules/pool/jobs/xo-pool-restore-rolling-update-item.job.ts'
import type { FrontXoPool } from '@/modules/pool/remote-resources/use-xo-pool-collection.ts'
import { toComputed } from '@core/utils/to-computed.util.ts'
import type { PoolRollingUpdateRecoveryUnrestoredItem } from '@vates/types'
import { computed, type MaybeRefOrGetter, ref, watch } from 'vue'

export function usePoolRollingUpdateItemRestore(
  rawPool: MaybeRefOrGetter<FrontXoPool>,
  runAndReload: RollingUpdateActionRunner
) {
  const pool = toComputed(rawPool)

  const itemToRestore = ref<PoolRollingUpdateRecoveryUnrestoredItem>()

  const restoredRollingUpdateItems = ref<PoolRollingUpdateRecoveryUnrestoredItem[]>([])

  const { run, isRunning: isRestoringRollingUpdateItem } = useXoPoolRestoreRollingUpdateItemJob(pool, itemToRestore)

  const restoringRollingUpdateItem = computed(() =>
    isRestoringRollingUpdateItem.value ? itemToRestore.value : undefined
  )

  watch(
    () => pool.value.id,
    () => {
      restoredRollingUpdateItems.value = []
    }
  )

  function restoreRollingUpdateItem(item: PoolRollingUpdateRecoveryUnrestoredItem) {
    itemToRestore.value = item

    return runAndReload(async () => {
      await run()

      restoredRollingUpdateItems.value.push(item)
    })
  }

  return {
    restoreRollingUpdateItem,
    isRestoringRollingUpdateItem,
    restoringRollingUpdateItem,
    restoredRollingUpdateItems,
  }
}
