import type { XoProxyEditPayload } from '@/modules/proxy/jobs/xo-proxy-edit-args.ts'
import { useXoProxyEditJob } from '@/modules/proxy/jobs/xo-proxy-edit.job.ts'
import type { FrontXoProxy } from '@/modules/proxy/remote-resources/use-xo-proxy-collection.ts'
import type { LeafActionItem } from '@core/components/menu/VtsActionsMenu.vue'
import { KEEP_OVERLAY_OPEN } from '@core/packages/overlay/symbols.ts'
import { useOverlay } from '@core/packages/overlay/use-overlay.ts'
import { toComputed } from '@core/utils/to-computed.util.ts'
import { reactiveComputed } from '@vueuse/core'
import { computed, type MaybeRefOrGetter, ref } from 'vue'
import { useI18n } from 'vue-i18n'

export function useXoProxyEdit(rawProxy: MaybeRefOrGetter<FrontXoProxy>) {
  const proxy = toComputed(rawProxy)

  const { t } = useI18n()

  const editPayload = ref<XoProxyEditPayload>()

  const {
    run: runEdit,
    canRun: canEdit,
    isRunning: isEditing,
    errorMessage: editErrorMessage,
  } = useXoProxyEditJob(proxy, editPayload)

  const { open: openEditDrawer } = useOverlay({
    component: () => import('@/modules/proxy/components/drawer/ProxyEditDrawer.vue'),
    events: {
      onConfirm: async (payload: XoProxyEditPayload) => {
        editPayload.value = payload

        try {
          await runEdit()
        } catch (error) {
          console.error(`Error when editing the proxy ${proxy.value.id}`, error)

          return KEEP_OVERLAY_OPEN
        }
      },
      onCancel: true,
    },
  })

  const editDrawerProps = reactiveComputed(() => ({ proxy: proxy.value }))

  const editAction = computed(
    (): LeafActionItem => ({
      label: t('action:edit'),
      icon: 'action:edit',
      onClick: () => openEditDrawer({ props: editDrawerProps }),
      disabled: !canEdit.value,
      busy: isEditing.value,
      hint: editErrorMessage.value,
    })
  )

  return {
    editAction,
  }
}
