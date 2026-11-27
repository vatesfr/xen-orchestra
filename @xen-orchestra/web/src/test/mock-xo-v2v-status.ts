import type { useXoV2vStatus as realUseXoV2vStatus } from '@/modules/v2v/remote-resources/use-xo-v2v-status.ts'
import type { V2vPrerequisiteState } from '@/modules/v2v/utils/v2v-prerequisite.util.ts'
import { defineMockState } from '@/test/shared-mocks.ts'
import { mockModule } from '@/test/spy-on-module.ts'

// Shared state of the mocked V2V status: a test sets the prerequisite it needs
export const v2vStatusMock = defineMockState(() => ({
  canConnectV2vSource: true,
  v2vPrerequisite: { state: 'ok' } as V2vPrerequisiteState,
}))

// Mocked with `mockXoV2vStatus()`
export const useXoV2vStatus = (() => ({
  canConnectV2vSource: v2vStatusMock.canConnectV2vSource,
  v2vPrerequisite: v2vStatusMock.v2vPrerequisite,
})) as unknown as typeof realUseXoV2vStatus

// Replaces the module in every test of the file: call it at the top level of the test file
export function mockXoV2vStatus() {
  mockModule(
    import('@/modules/v2v/remote-resources/use-xo-v2v-status.ts'),
    () => import('@/test/mock-xo-v2v-status.ts')
  )
}
