import { createModalMock } from '@/test/mock-modal.ts'
import { useDiscardChangesModal } from '@core/composables/modals/use-discard-changes-modal.ts'

// The question cannot be answered from a unit test: the test answers it here, reset it in `beforeEach`
export const discardChangesModalMock = createModalMock(useDiscardChangesModal)
