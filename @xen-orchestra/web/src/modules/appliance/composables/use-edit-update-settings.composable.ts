import {
  type EditUpdateSettingsPayload,
  useXoaUpdateSettingsEditJob,
} from '@/modules/appliance/jobs/xoa-update-settings-edit.job.ts'
import { useXoaPackages } from '@/modules/appliance/remote-resources/use-xoa-packages.ts'
import { useXoaUpdateChannel } from '@/modules/appliance/remote-resources/use-xoa-update-channel.ts'
import { useXoaUpdateChannels } from '@/modules/appliance/remote-resources/use-xoa-update-channels.ts'
import { useOverlay } from '@core/packages/overlay/use-overlay.ts'
import { reactiveComputed } from '@vueuse/core'
import { computed, ref } from 'vue'

export function useEditUpdateSettings() {
  const { channel, isChannelReady, reloadChannel } = useXoaUpdateChannel()

  const { channels, areChannelsReady } = useXoaUpdateChannels()

  const { checkUpdates } = useXoaPackages()

  const payload = ref<EditUpdateSettingsPayload>()

  const { run, isRunning: isEditingUpdateSettings } = useXoaUpdateSettingsEditJob(payload)

  const areUpdateSettingsReady = computed(() => isChannelReady.value && areChannelsReady.value)

  const { open } = useOverlay({
    component: () => import('@/modules/appliance/components/drawer/EditUpdateSettingsDrawer.vue'),
    events: {
      onConfirm: async (newPayload: EditUpdateSettingsPayload) => {
        payload.value = newPayload

        try {
          await run()
        } catch (error) {
          console.error('Error when editing the update settings', error)
        }

        await reloadChannel()

        void checkUpdates()
      },
      onCancel: true,
    },
  })

  const props = reactiveComputed(() => ({
    channel: channel.value,
    channels: channels.value,
  }))

  function openEditUpdateSettingsDrawer() {
    return open({ props })
  }

  return {
    openEditUpdateSettingsDrawer,
    isEditingUpdateSettings,
    areUpdateSettingsReady,
  }
}
