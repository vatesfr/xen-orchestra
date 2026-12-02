import { createModalMock } from '@/test/mock-modal.ts'
import { confirmOpenedModal } from '@/test/mock-overlay.ts'
import { useDeleteModal } from '@core/composables/modals/use-delete-modal.ts'

// The confirmation overlay cannot be answered from a unit test: the test answers it here, reset it in `beforeEach`
export const deleteModalMock = {
  ...createModalMock(useDeleteModal),
  // For a confirmation that runs its `onConfirm` event instead of awaiting the answer
  confirm() {
    confirmOpenedModal([this])
  },
}
