<template>
  <span v-if="task.nameParts || task.name" class="vts-task-name">
    <template v-if="task.nameParts">
      <UiLink
        v-for="(part, index) in task.nameParts"
        :key="index"
        :class="{ object: part.icon !== undefined }"
        :size
        :display-inline="part.icon === undefined"
        :to="getPartLink(part)"
        :icon="part.icon"
      >
        {{ part.text }}
      </UiLink>
    </template>
    <UiLink v-else :size display-inline :to="task.to">{{ task.name }}</UiLink>
    <UiLink v-if="task.object" class="task-object" :size :to="task.object.to" :icon="task.object.icon">
      {{ task.object.text }}
    </UiLink>
  </span>
</template>

<script lang="ts" setup>
import UiLink from '@core/components/ui/link/UiLink.vue'
import type { Task, TaskObjectSegment } from '@core/components/ui/task-item/UiTaskItem.vue'

const { task, size } = defineProps<{
  task: Pick<Task, 'name' | 'nameParts' | 'object' | 'to'>
  size: 'small' | 'medium'
}>()

function getPartLink(part: TaskObjectSegment) {
  return part.icon !== undefined || part.to !== undefined ? part.to : task.to
}
</script>

<style lang="postcss" scoped>
.vts-task-name {
  line-height: 1.2;

  .object {
    margin-inline-start: 0.8rem;
  }

  .task-object {
    margin-inline-start: 1.2rem;
  }
}
</style>
