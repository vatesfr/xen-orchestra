import { getV2vPrerequisiteState } from '@/modules/v2v/utils/v2v-prerequisite.util.ts'
import { BASE_URL } from '@/shared/utils/fetch.util.ts'
import { defineRemoteResource } from '@core/packages/remote-resource/define-remote-resource.ts'
import type { V2V_PLATFORM, XoV2vStatus } from '@vates/types'

export const useXoV2vStatus = defineRemoteResource({
  url: `${BASE_URL}/v2v/status`,
  pollingIntervalMs: false,
  initialData: () => undefined as XoV2vStatus | undefined,
  state: (status, context) => ({
    // Each platform has its own prerequisite: one failing must not prevent an import from the other
    getV2vPrerequisite: (platform: V2V_PLATFORM) =>
      getV2vPrerequisiteState({
        status: status.value,
        hasError: context.hasError.value,
        platform,
      }),
  }),
})
