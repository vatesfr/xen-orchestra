import type { useXoV2vStatus as realUseXoV2vStatus } from '@/modules/v2v/remote-resources/use-xo-v2v-status.ts'
import type { V2vPrerequisiteState } from '@/modules/v2v/utils/v2v-prerequisite.util.ts'
import { mockModule } from '@/test/spy-on-module.ts'
import { V2V_PLATFORM } from '@vates/types'
import { ref } from 'vue'

function createMetPrerequisites(): Record<V2V_PLATFORM, V2vPrerequisiteState> {
  return { [V2V_PLATFORM.VMWARE]: { state: 'ok' }, [V2V_PLATFORM.HYPERV]: { state: 'ok' } }
}

// Shared state of the mocked V2V status: a test sets the prerequisite of the platform it needs, reset it in `beforeEach`
export const v2vStatusMock = {
  prerequisites: ref(createMetPrerequisites()),
  reset() {
    this.prerequisites.value = createMetPrerequisites()
  },
}

// Mocked with `mockXoV2vStatus()`
export const useXoV2vStatus = (() => ({
  getV2vPrerequisite: (platform: V2V_PLATFORM) => v2vStatusMock.prerequisites.value[platform],
})) as unknown as typeof realUseXoV2vStatus

// Replaces the module in every test of the file: call it at the top level of the test file
export function mockXoV2vStatus() {
  mockModule(
    import('@/modules/v2v/remote-resources/use-xo-v2v-status.ts'),
    () => import('@/test/mock-xo-v2v-status.ts')
  )
}
