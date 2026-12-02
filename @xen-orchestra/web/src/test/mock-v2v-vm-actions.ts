import {
  useV2vNewVmActions,
  useV2vNotFoundVmActions,
  useV2vResumedVmActions,
} from '@/modules/v2v/composables/use-v2v-vm-actions.composable.ts'
import { createActionItem } from '@/test/create-action-item.ts'
import { mockedExport } from '@/test/spy-on-module.ts'
import { computed } from 'vue'

function createMoreActions(label: string) {
  return computed(() => [createActionItem({ label, accent: 'danger' })])
}

// The action composables open the settings drawer or delete an import VM through the REST API: a component test gets
// fake actions instead, each call its own. Reset in `beforeEach`
export const v2vVmActionsMock = {
  useV2vNewVmActions: mockedExport(useV2vNewVmActions),
  useV2vResumedVmActions: mockedExport(useV2vResumedVmActions),
  useV2vNotFoundVmActions: mockedExport(useV2vNotFoundVmActions),
  reset() {
    this.useV2vNewVmActions.mockImplementation(() => ({
      editAction: computed(() => createActionItem({ label: 'Edit settings', icon: 'action:edit' })),
      moreActions: createMoreActions('Remove from list'),
    }))
    this.useV2vResumedVmActions.mockImplementation(() => ({
      editAction: computed(() =>
        createActionItem({ label: 'Edit settings', disabled: true, hint: 'Locked since the first sync' })
      ),
      moreActions: createMoreActions('Delete'),
    }))
    this.useV2vNotFoundVmActions.mockImplementation(() => ({ moreActions: createMoreActions('Remove from list') }))
  },
}
