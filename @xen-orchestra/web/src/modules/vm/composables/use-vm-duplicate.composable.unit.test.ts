import VmDuplicateDrawer from '@/modules/vm/components/drawer/VmDuplicateDrawer.vue'
import { useVmDuplicate } from '@/modules/vm/composables/use-vm-duplicate.composable.ts'
import { type DuplicateVmPayload, useXoVmDuplicateJob } from '@/modules/vm/jobs/xo-vm-duplicate.job.ts'
import type { FrontXoVm } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import { createJobStub } from '@/test/create-job-result.ts'
import { createVm } from '@/test/create-vm.ts'
import { itOpensDrawer, itRunsJobFromDrawer } from '@/test/drawer-job.ts'
import { itExposesJobState } from '@/test/job-cases.ts'
import { overlayMock, mockOverlay } from '@/test/mock-overlay.ts'
import { mountComposable } from '@/test/mount-composable.ts'

const createJob = createJobStub(useXoVmDuplicateJob)

mockOverlay()

const VM = createVm()

const PAYLOAD: DuplicateVmPayload = { name_label: 'Test VM_COPY', fast: true }

beforeEach(() => {
  createJob.reset()
  overlayMock.reset()
})

function mountVmDuplicate(vm: FrontXoVm = VM) {
  return mountComposable(() => useVmDuplicate(vm)).wrapper.vm
}

itExposesJobState('exposes whether the VM can be duplicated and is being duplicated', {
  job: createJob,
  mount: mountVmDuplicate,
  stateNames: { canRun: 'canDuplicateVm', isRunning: 'isDuplicatingVm' },
})

describe('duplicateVm', () => {
  itOpensDrawer('opens the duplication drawer on the VM', {
    open: () => mountVmDuplicate().duplicateVm(),
    drawer: VmDuplicateDrawer,
    props: { vm: VM },
  })
})

describe('onConfirm', () => {
  itRunsJobFromDrawer({
    target: { subject: 'VM', create: createVm },
    mount: mountVmDuplicate,
    job: createJob,
    payload: PAYLOAD,
    detached: {},
  })
})
