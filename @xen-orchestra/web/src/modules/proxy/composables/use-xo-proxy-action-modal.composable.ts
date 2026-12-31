import type { FrontXoProxy } from '@/modules/proxy/remote-resources/use-xo-proxy-collection.ts'
import type { ProxyActions } from '@core/types/object.type.ts'
import { useActionModal } from '@core/composables/modals/use-action-modal.ts'

export function useXoProxyActionModal() {
  const { open } = useActionModal()

  function openProxyActionModal(action: ProxyActions, proxies: FrontXoProxy[], onConfirm: () => void) {
    const isUpgrade = action === 'upgrade'

    return open({
      props: {
        accent: isUpgrade ? 'info' : 'warning',
        icon: isUpgrade ? 'status:info-picto' : 'status:warning-picto',
        object: 'proxy',
        action,
        proxyCount: proxies.length,
        proxyName: proxies[0]?.name,
      },
      events: {
        onConfirm,
      },
    })
  }

  return {
    openProxyActionModal,
  }
}
