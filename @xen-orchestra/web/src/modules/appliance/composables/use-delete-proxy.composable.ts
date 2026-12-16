import { useXoaProxyDeleteJob } from '@/modules/appliance/jobs/xoa-proxy-delete.job.ts'
import { useXoaPackages } from '@/modules/appliance/remote-resources/use-xoa-packages.ts'
import { useXoaProxy } from '@/modules/appliance/remote-resources/use-xoa-proxy.ts'
import type { XoaProxy } from '@/modules/appliance/types/xoa-proxy.type.ts'
import { formatProxyAddress } from '@/modules/appliance/utils/xoa-proxy-address.util.ts'
import { useDeleteModal } from '@core/composables/modals/use-delete-modal.ts'
import { toComputed } from '@core/utils/to-computed.util.ts'
import type { MaybeRefOrGetter } from 'vue'
import { useI18n } from 'vue-i18n'

export function useDeleteProxy(rawProxy: MaybeRefOrGetter<XoaProxy>) {
  const proxy = toComputed(rawProxy)

  const { t } = useI18n()

  const { reloadProxy } = useXoaProxy()

  const { checkUpdates } = useXoaPackages()

  const { run, isRunning: isDeletingProxy } = useXoaProxyDeleteJob()

  const { open } = useDeleteModal()

  function openDeleteProxyModal() {
    return open({
      props: {
        accent: 'danger',
        subject: formatProxyAddress(proxy.value),
        description: t('modal:delete-proxy-message'),
        confirmLabel: t('action:delete-proxy'),
      },
      events: {
        onConfirm: () =>
          run({
            detached: true,
            onSuccess: async () => {
              await reloadProxy()

              void checkUpdates()
            },
          }),
      },
    })
  }

  return {
    openDeleteProxyModal,
    isDeletingProxy,
  }
}
