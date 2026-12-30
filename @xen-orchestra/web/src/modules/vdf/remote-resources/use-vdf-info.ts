import { BASE_URL } from '@/shared/utils/fetch.util.ts'
import { defineRemoteResource } from '@core/packages/remote-resource/define-remote-resource.ts'
import { computed, type Ref } from 'vue'

export type VdfAgentAlert = { id: string; poolId: string; host: string; state: 'missing' | 'stopped' | 'stale' }
type VdfInfo = {
  agentAlerts?: VdfAgentAlert[]
  techPreview?: boolean
  supportsSetQuarantine?: boolean
  supportsSharedDrafts?: boolean
}

// Answers while the vdf plugin is loaded (tech preview, opt-in): polled
// slowly, so that unloading the plugin hides the firewall interface
export const useVdfInfo = defineRemoteResource({
  url: `${BASE_URL}/plugins/vdf/info`,
  pollingIntervalMs: 60_000,
  // Replace instead of merging: an older plugin can omit a previously advertised capability.
  onDataReceived: async (info: Ref<VdfInfo | undefined>, received: VdfInfo) => {
    info.value = received
  },
  state: (info: Ref<VdfInfo | undefined>, context) => ({
    quarantineMode: computed<'dedicated' | 'tags' | undefined>(() => {
      if (context.hasError.value || info.value?.techPreview !== true) {
        return undefined
      }

      return info.value.supportsSetQuarantine === true ? 'dedicated' : 'tags'
    }),
    info,
    isVdfInfoReady: context.isReady,
    hasVdfInfoError: context.hasError,
  }),
})
