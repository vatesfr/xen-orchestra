import { useXoaProxyDeleteJob } from '@/modules/appliance/jobs/xoa-proxy-delete.job.ts'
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

  const { run, isRunning: isDeletingProxy } = useXoaProxyDeleteJob()

  const { open } = useDeleteModal()

  async function deleteProxy() {
    try {
      await run()
    } catch (error) {
      console.error('Error when deleting the proxy', error)
      return
    }

    await reloadProxy()
  }

  function openDeleteProxyModal() {
    return open({
      props: {
        accent: 'danger',
        subject: formatProxyAddress(proxy.value),
        description: t('modal:delete-proxy-message'),
        confirmLabel: t('action:delete-proxy'),
      },
      events: {
        onConfirm: () => {
          void deleteProxy()
        },
      },
    })
  }

  return {
    openDeleteProxyModal,
    isDeletingProxy,
  }
}
