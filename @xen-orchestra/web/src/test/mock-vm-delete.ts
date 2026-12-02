import { useVmDelete } from '@/modules/vm/composables/use-vm-delete.composable.ts'
import { createJobStub, toJobComposableResult } from '@/test/create-job-result.ts'

// `useVmDelete` calls the REST API and opens modals: a test of one of its callers sets its state, reset it in
// `beforeEach`
export const vmDeleteMock = createJobStub(useVmDelete, result =>
  toJobComposableResult(result, 'deleteVms', 'isDeletingVms')
)
