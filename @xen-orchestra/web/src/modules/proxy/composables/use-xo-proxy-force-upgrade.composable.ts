import { useXoProxyActionModal } from '@/modules/proxy/composables/use-xo-proxy-action-modal.composable.ts'
import { useXoProxyUpgradeJob } from '@/modules/proxy/jobs/xo-proxy-upgrade.job.ts'
import type { FrontXoProxy } from '@/modules/proxy/remote-resources/use-xo-proxy-collection.ts'
import type { LeafActionItem } from '@core/components/menu/VtsActionsMenu.vue'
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

  const { openProxyActionModal } = useXoProxyActionModal()

  const forceUpgradeAction = computed(
    (): LeafActionItem => ({
      label: t('action:force-upgrade'),
      icon: 'action:force-download',
      accent: 'warning',
      onClick: () => openProxyActionModal('force-upgrade', proxies.value, () => runForceUpgrade({ detached: true })),
      disabled: !canForceUpgrade.value,
      busy: isForceUpgrading.value,
      hint: forceUpgradeErrorMessage.value,
    })
  )

  return {
    forceUpgradeAction,
  }
}
