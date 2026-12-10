<template>
  <ComponentStory
    v-slot="{ properties }"
    :presets
    :params="[
      prop('task').type('object').required().widget().preset(pendingBackupTask),
      prop('showEyeIcon').type('boolean').widget(boolean()).preset(true),
      prop('showAbort').bool().widget().help('Reserves the abort column; the button shows on pending abortable tasks'),
      prop('showUnread').bool().widget().help('Reserves the unread dot column'),
      prop('unread').bool().widget(),
      event('select').args({ id: 'string' }),
      event('abort').args({ id: 'string' }),
    ]"
  >
    <UiTaskItem v-bind="properties" />
  </ComponentStory>
</template>

<script lang="ts" setup>
import ComponentStory from '@/components/component-story/ComponentStory.vue'
import { event, prop } from '@/libs/story/story-param.ts'
import { boolean } from '@/libs/story/story-widget.ts'
import {
  completedWithRootLinkTask,
  failedWithWarningsTask,
  migrationNamePartsTask,
  pendingBackupTask,
  pendingFullProgressTask,
} from '@/stories/web-core/ui/task-item/mock-tasks.ts'
import UiTaskItem from '@core/components/ui/task-item/UiTaskItem.vue'

const presets: Record<
  string,
  {
    props?: Record<string, unknown>
  }
> = {
  'Pending backup': {
    props: {
      task: pendingBackupTask,
      showEyeIcon: true,
      showAbort: false,
      showUnread: false,
      unread: false,
    },
  },
  'Completed + root link': {
    props: {
      task: completedWithRootLinkTask,
      showEyeIcon: true,
      showAbort: false,
      showUnread: false,
      unread: false,
    },
  },
  'Failed + warnings': {
    props: {
      task: failedWithWarningsTask,
      showEyeIcon: true,
      showAbort: false,
      showUnread: false,
      unread: false,
    },
  },
  'Migration (nameParts)': {
    props: {
      task: migrationNamePartsTask,
      showEyeIcon: true,
      showAbort: false,
      showUnread: false,
      unread: false,
    },
  },
  'Sidebar (abort + unread)': {
    props: {
      task: pendingBackupTask,
      showEyeIcon: false,
      showAbort: true,
      showUnread: true,
      unread: true,
    },
  },
  'Large row (eye + abort)': {
    props: {
      task: pendingBackupTask,
      showEyeIcon: true,
      showAbort: true,
      showUnread: false,
      unread: false,
    },
  },
  'Abort requested': {
    props: {
      task: pendingFullProgressTask,
      showEyeIcon: true,
      showAbort: true,
      showUnread: false,
      unread: false,
    },
  },
}
</script>
