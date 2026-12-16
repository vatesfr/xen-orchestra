<template>
  <VtsContentSidePanel class="updates">
    <div class="container">
      <UiAlert v-if="actionError !== undefined" accent="danger">{{ actionError }}</UiAlert>
      <UiAlert v-if="hasRecoveryError && recovery !== undefined" accent="warning">
        {{ t('rolling-update:stale-record') }}
      </UiAlert>
      <VtsStateHero v-if="isLoading" format="page" type="busy" size="medium" />
      <VtsStateHero v-else-if="hasRecoveryError && recovery === undefined" format="page" type="error" size="medium">
        {{ t('error-no-data') }}
      </VtsStateHero>
      <PoolUpdatesBlocked
        v-else-if="recovery?.status === 'blocked'"
        :blocked-reason="recovery.blockedReason"
        :is-busy
        @force-close="forceCloseRollingUpdate()"
      />
      <PoolUpdatesRun
        v-else-if="run !== undefined && runState !== undefined"
        :run
        :state="runState"
        :task
        :restored-items="restoredRollingUpdateItems"
        :restoring-item="restoringRollingUpdateItem"
        :is-busy
        :can-resume="canResumeRollingUpdate"
        :can-close="canCloseRollingUpdate"
        @resume="resumeRollingUpdate()"
        @close="isForced => (isForced ? forceCloseRollingUpdate() : closeRollingUpdate())"
        @restore="item => restoreRollingUpdateItem(item)"
      />
      <VtsStateHero v-else-if="state === 'up-to-date'" format="page" type="all-done" size="medium">
        {{ t('rolling-update:pool-up-to-date') }}
      </VtsStateHero>
      <PoolUpdatesStart
        v-else
        :pool
        :is-starting="isStartingRollingUpdate"
        :can-start="canStartRollingUpdate"
        :restricted="isRollingUpdateRestricted"
        @start="startRollingUpdate()"
      />
    </div>
    <template #panel>
      <TaskSidePanel :task="selectedTask" @close="selectedTask = undefined" />
    </template>
  </VtsContentSidePanel>
</template>

<script lang="ts" setup>
import PoolUpdatesBlocked from '@/modules/pool/components/updates/PoolUpdatesBlocked.vue'
import PoolUpdatesRun from '@/modules/pool/components/updates/PoolUpdatesRun.vue'
import PoolUpdatesStart from '@/modules/pool/components/updates/PoolUpdatesStart.vue'
import { usePoolRollingUpdateClose } from '@/modules/pool/composables/use-pool-rolling-update-close.composable.ts'
import { usePoolRollingUpdateForceClose } from '@/modules/pool/composables/use-pool-rolling-update-force-close.composable.ts'
import { usePoolRollingUpdateItemRestore } from '@/modules/pool/composables/use-pool-rolling-update-item-restore.composable.ts'
import { usePoolRollingUpdateResume } from '@/modules/pool/composables/use-pool-rolling-update-resume.composable.ts'
import { usePoolRollingUpdateStart } from '@/modules/pool/composables/use-pool-rolling-update-start.composable.ts'
import { usePoolRollingUpdateState } from '@/modules/pool/composables/use-pool-rolling-update-state.composable.ts'
import type { FrontXoPool } from '@/modules/pool/remote-resources/use-xo-pool-collection.ts'
import { useXoPoolTasksCollection } from '@/modules/pool/remote-resources/use-xo-pool-tasks-collection.ts'
import TaskSidePanel from '@/modules/task/components/list/panel/TaskSidePanel.vue'
import type { FrontXoTask } from '@/modules/task/remote-resources/use-xo-task-collection.ts'
import VtsContentSidePanel from '@core/components/layout/VtsContentSidePanel.vue'
import VtsStateHero from '@core/components/state-hero/VtsStateHero.vue'
import UiAlert from '@core/components/ui/alert/UiAlert.vue'
import { useRouteQuery } from '@core/composables/route-query.composable.ts'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const { pool } = defineProps<{
  pool: FrontXoPool
}>()

const { t } = useI18n()

const {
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
} = usePoolRollingUpdateState(() => pool)

const { startRollingUpdate, canStartRollingUpdate, isStartingRollingUpdate } = usePoolRollingUpdateStart(
  () => pool,
  () => state.value === 'before-start' && !isRollingUpdateRestricted.value,
  runAndReload
)

const { resumeRollingUpdate, canResumeRollingUpdate, isResumingRollingUpdate } = usePoolRollingUpdateResume(
  () => pool,
  run,
  runAndReload
)

const { closeRollingUpdate, canCloseRollingUpdate, isClosingRollingUpdate } = usePoolRollingUpdateClose(
  () => pool,
  recovery,
  runAndReload
)

const { forceCloseRollingUpdate } = usePoolRollingUpdateForceClose(() => pool, recovery, runAndReload)

const {
  restoreRollingUpdateItem,
  isRestoringRollingUpdateItem,
  restoringRollingUpdateItem,
  restoredRollingUpdateItems,
} = usePoolRollingUpdateItemRestore(() => pool, runAndReload)

const isLoading = computed(() => {
  if (isRollingUpdateRestricted.value) {
    return false
  }

  return !isRecoveryReady.value || (isCheckingPatches.value && recovery.value === undefined)
})

const isBusy = computed(
  () =>
    isStartingRollingUpdate.value ||
    isResumingRollingUpdate.value ||
    isClosingRollingUpdate.value ||
    isRestoringRollingUpdateItem.value
)

const { getTaskById } = useXoPoolTasksCollection({}, () => pool.id)

const selectedTask = useRouteQuery<FrontXoTask | undefined>('id', {
  toData: id => getTaskById(id as FrontXoTask['id']),
  toQuery: task => task?.id ?? '',
})
</script>

<style lang="postcss" scoped>
.updates {
  .container {
    display: flex;
    flex-direction: column;
    height: fit-content;
    gap: 0.8rem;
    margin: 0.8rem;
  }
}
</style>
