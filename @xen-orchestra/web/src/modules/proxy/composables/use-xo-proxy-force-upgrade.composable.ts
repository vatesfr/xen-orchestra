import { useXoProxyUpgradeJob } from '@/modules/proxy/jobs/xo-proxy-upgrade.job.ts'
import type { FrontXoProxy } from '@/modules/proxy/remote-resources/use-xo-proxy-collection.ts'
import { getProxiesModalTextArgs } from '@/modules/proxy/utils/xo-proxy.util.ts'
import type { LeafActionItem } from '@core/components/menu/VtsActionsMenu.vue'
import { useOverlay } from '@core/packages/overlay/use-overlay.ts'
import { toComputed } from '@core/utils/to-computed.util.ts'
import { computed, type MaybeRefOrGetter } from 'vue'
import { useI18n } from 'vue-i18n'

export function useXoProxyForceUpgrade(rawProxies: MaybeRefOrGetter<FrontXoProxy[]>) {
  const proxies = toComputed(rawProxies)

  const { t } = useI18n()

  const {
    run: runForceUpgrade,
    canRun: canForceUpgrade,
    isRunning: isForceUpgrading,
    errorMessage: forceUpgradeErrorMessage,
  } = useXoProxyUpgradeJob(proxies, { force: true })

  const { open: openForceUpgradeModal } = useOverlay({
    component: () => import('@/modules/proxy/components/modal/ProxyConfirmModal.vue'),
    events: {
      onConfirm: () => runForceUpgrade({ detached: true }),
      onCancel: true,
    },
  })

  const forceUpgradeAction = computed(
    (): LeafActionItem => ({
      label: t('action:force-upgrade'),
      icon: 'action:force',
      onClick: () =>
        openForceUpgradeModal({
          props: {
            accent: 'warning',
            icon: 'status:warning-picto',
            title: t('modal:proxy-force-upgrade-title', getProxiesModalTextArgs(proxies.value)),
            description: t('modal:proxy-force-upgrade-message', { n: proxies.value.length }),
            confirmLabel: t('action:force-upgrade'),
          },
        }),
      disabled: !canForceUpgrade.value,
      busy: isForceUpgrading.value,
      hint: forceUpgradeErrorMessage.value,
    })
  )

  return {
    forceUpgradeAction,
  }
}
