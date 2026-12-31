<template>
  <UiPanelCard class="task-quick-infos-card">
    <UiPanelCardTitle
      :id="task.id"
      size="medium"
      :label="task.properties.name"
      :icon="task.properties.name !== undefined ? 'fa:bars-progress' : undefined"
    >
      <template v-if="nameParts" #label>
        <span>
          <template v-for="(part, index) in nameParts" :key="index">
            <UiLink
              v-if="part.to !== undefined || part.icon !== undefined"
              class="object"
              size="small"
              :to="part.to"
              :icon="part.icon"
            >
              {{ part.text }}
            </UiLink>
            <template v-else>{{ part.text }}</template>
          </template>
        </span>
      </template>
    </UiPanelCardTitle>
    <VtsCardRowList class="content">
      <VtsCardRowKeyValue v-if="object !== undefined">
        <template #key>{{ t('object') }}</template>
        <template #value>
          <UiLink size="small" :to="object.to" :icon="object.icon">{{ object.text }}</UiLink>
        </template>
        <template v-if="!object.isUnknown" #addons>
          <VtsCopyButton :value="object.text" />
        </template>
      </VtsCardRowKeyValue>
      <VtsCardRowKeyValue v-if="objectId !== undefined">
        <template #key>{{ t('object-id') }}</template>
        <template #value>{{ objectId }}</template>
        <template #addons>
          <VtsCopyButton :value="objectId" />
        </template>
      </VtsCardRowKeyValue>
      <VtsCardRowKeyValue>
        <template #key>{{ t('task-type') }}</template>
        <template #value>
          <UiTagsList v-if="task.properties.type !== undefined">
            <VtsTag :value="task.properties.type" />
          </UiTagsList>
        </template>
        <template v-if="task.properties.type !== undefined" #addons>
          <VtsCopyButton :value="task.properties.type" />
        </template>
      </VtsCardRowKeyValue>
      <VtsCardRowKeyValue>
        <template #key>{{ t('by') }}</template>
        <template v-if="user" #value>
          <div class="user">
            <UiUserLogo size="extra-small" />
            {{ user.name }}
          </div>
        </template>
        <template v-if="user && user.name" #addons>
          <VtsCopyButton :value="user.name" />
        </template>
      </VtsCardRowKeyValue>
      <VtsCardRowKeyValue>
        <template #key>{{ t('task:started') }}</template>
        <template #value>{{ formattedStartDate }}</template>
      </VtsCardRowKeyValue>
      <VtsCardRowKeyValue>
        <template #key>{{ task.status === 'pending' ? t('estimated-end') : t('task:ended') }}</template>
        <template #value>
          {{ formattedEndDate }}
        </template>
      </VtsCardRowKeyValue>
      <VtsCardRowKeyValue v-if="formattedSize !== undefined">
        <template #key>{{ t('size') }}</template>
        <template #value>{{ formattedSize }}</template>
      </VtsCardRowKeyValue>
      <VtsCardRowKeyValue v-if="!hideReadingSpeed && formattedSpeed !== undefined">
        <template #key>{{ task.status === 'pending' ? t('reading-speed') : t('average-reading-speed') }}</template>
        <template #value>{{ formattedSpeed }}</template>
      </VtsCardRowKeyValue>
      <VtsCardRowKeyValue>
        <template #key>{{ t('status') }}</template>
        <template #value>
          <UiTagsList>
            <UiTag :accent="taskAccent" variant="secondary">
              {{ task.status }}
            </UiTag>
          </UiTagsList>
        </template>
        <template v-if="task.status" #addons>
          <UiCircleProgressBar :accent="progressAccent" size="small" :value="progress" />
        </template>
      </VtsCardRowKeyValue>
    </VtsCardRowList>
  </UiPanelCard>
</template>

<script lang="ts" setup>
import { useXoTaskNameResolver } from '@/modules/task/composables/xo-task-name-resolver.composable.ts'
import type { FrontXoTask } from '@/modules/task/remote-resources/use-xo-task-collection.ts'
import { getTaskObjectId } from '@/modules/task/utils/xo-task-object.util.ts'
import { getTaskAccents, getTaskAverageReadingSpeed, getTaskReadingSpeed } from '@/modules/task/utils/xo-task.util.ts'
import { useXoUserResource } from '@/modules/user/remote-resources/use-xo-user.ts'
import VtsCardRowKeyValue from '@core/components/card/VtsCardRowKeyValue.vue'
import VtsCardRowList from '@core/components/card/VtsCardRowList.vue'
import VtsCopyButton from '@core/components/copy-button/VtsCopyButton.vue'
import VtsTag from '@core/components/tag/VtsTag.vue'
import UiCircleProgressBar from '@core/components/ui/circle-progress-bar/UiCircleProgressBar.vue'
import UiLink from '@core/components/ui/link/UiLink.vue'
import UiPanelCard from '@core/components/ui/panel-card/UiPanelCard.vue'
import UiPanelCardTitle from '@core/components/ui/panel-card-title/UiPanelCardTitle.vue'
import UiTag from '@core/components/ui/tag/UiTag.vue'
import UiTagsList from '@core/components/ui/tag/UiTagsList.vue'
import UiUserLogo from '@core/components/ui/user-logo/UiUserLogo.vue'
import { formatSize } from '@core/utils/size.util.ts'
import { formatSpeed } from '@core/utils/speed.util.ts'
import { formatDateTime } from '@core/utils/time.util.ts'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const { task, hideReadingSpeed = false } = defineProps<{
  task: FrontXoTask
  /** when the reading speed is shown elsewhere, as a chart */
  hideReadingSpeed?: boolean
}>()

const { t } = useI18n()

const { resolveTaskObject, resolveUuidsInName } = useXoTaskNameResolver()

const nameParts = computed(() => (task.properties.name ? resolveUuidsInName(task.properties.name) : undefined))

const object = computed(() => resolveTaskObject(task.properties))

const objectId = computed(() => getTaskObjectId(task.properties))

const { user } = useXoUserResource({}, () => task.properties.userId)

const progressAccent = computed(() => getTaskAccents(task.status).progressAccent)

const taskAccent = computed(() => getTaskAccents(task.status).statusAccent)

// TODO remove when progress is available for all tasks
const progress = computed(() => {
  if (task.status === 'pending' && !task.end) {
    return task.properties.progress ?? 0
  }

  return task.properties.progress ?? 100
})

// backup writers return `{ size }` in bytes as task result
const formattedSize = computed(() => {
  const size = task.result?.size

  return typeof size === 'number' ? formatSize(size, 2) : undefined
})

const formattedStartDate = computed(() => formatDateTime(task.start))
const formattedEndDate = computed(() => {
  if (task.end) {
    return formatDateTime(task.end)
  }

  const progress = task.properties.progress

  if (!progress) {
    return '-'
  }

  // progress is a percentage (0-100), not a ratio
  const elapsed = Date.now() - task.start
  const estimatedTotal = (elapsed * 100) / progress
  const endTimestamp = task.start + estimatedTotal

  return formatDateTime(endTimestamp)
})

// reading speed of the sources (disks, XVA) still read by this task and its subtasks, each source counted once whatever
// the number of targets: this is not the writing speed. Once the task has ended, this is its average reading speed
const formattedSpeed = computed(() => {
  const bytesPerSecond = getTaskReadingSpeed(task) ?? getTaskAverageReadingSpeed(task)

  return bytesPerSecond !== undefined ? formatSpeed(bytesPerSecond) : undefined
})
</script>

<style scoped lang="postcss">
.task-quick-infos-card {
  .object {
    margin-inline-start: 0.8rem;
  }

  .content {
    .user {
      display: flex;
      align-items: center;
      gap: 0.8rem;
    }
  }
}
</style>
