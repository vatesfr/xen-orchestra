import type { XenApiVbd, XenApiVm } from '@/libs/xen-api/xen-api.types.ts'
import { useVbdConnectJob } from '@/modules/vbd/jobs/vbd-connect.job.ts'
import { useVbdDisconnectJob } from '@/modules/vbd/jobs/vbd-disconnect.job.ts'
import type { ActionItem } from '@core/tables/column-definitions/action-column.ts'
import { useMapper } from '@core/packages/mapper'
import { useOverlay } from '@core/packages/overlay/use-overlay.ts'
import { CONNECTION_ACTION } from '@core/types/connection.ts'
import { toComputed } from '@core/utils/to-computed.util.ts'
import type { MaybeRefOrGetter } from 'vue'
import { useI18n } from 'vue-i18n'

export function useVbdConnection(options: { vbds: MaybeRefOrGetter<XenApiVbd[]>; vm: MaybeRefOrGetter<XenApiVm> }) {
  const vbds = toComputed(options.vbds)
  const vm = toComputed(options.vm)

  const { t } = useI18n()

  const connect = useVbdConnectJob(vbds, vm)
  const disconnect = useVbdDisconnectJob(vbds, vm)

  const { open } = useOverlay({
    component: () => import('@core/components/vbd-connection-modal/VtsVbdConnectionModal.vue'),
    events: { onConfirm: true, onCancel: true },
  })

  const connectionAction = useMapper(
    () => (vbds.value.some(vbd => vbd.currently_attached) ? CONNECTION_ACTION.DISCONNECT : CONNECTION_ACTION.CONNECT),
    () => ({
      connect: {
        label: t('action:connect'),
        icon: 'action:connect',
        onClick: () =>
          open({
            props: { action: CONNECTION_ACTION.CONNECT, count: vbds.value.length },
            events: { onConfirm: () => connect.run({ detached: true }) },
          }),
        disabled: !connect.canRun.value,
        busy: connect.isRunning.value,
        hint: connect.canRun.value ? undefined : connect.errorMessage.value,
      } satisfies ActionItem,
      disconnect: {
        label: t('action:disconnect'),
        icon: 'action:disconnect',
        onClick: () =>
          open({
            props: { action: CONNECTION_ACTION.DISCONNECT, count: vbds.value.length },
            events: { onConfirm: () => disconnect.run({ detached: true }) },
          }),
        disabled: !disconnect.canRun.value,
        busy: disconnect.isRunning.value,
        hint: disconnect.canRun.value ? undefined : disconnect.errorMessage.value,
      } satisfies ActionItem,
    }),
    'connect'
  )

  return { connectionAction }
}
