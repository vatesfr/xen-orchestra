import { useXoProxyUpgradeJob } from '@/modules/proxy/jobs/xo-proxy-upgrade.job.ts'
import type { FrontXoProxy } from '@/modules/proxy/remote-resources/use-xo-proxy-collection.ts'
import { getProxiesModalTextArgs } from '@/modules/proxy/utils/xo-proxy.util.ts'
import type { LeafActionItem } from '@core/components/menu/VtsActionsMenu.vue'
import { useOverlay } from '@core/packages/overlay/use-overlay.ts'
import { toComputed } from '@core/utils/to-computed.util.ts'
import { computed, type MaybeRefOrGetter, ref } from 'vue'
import { useI18n } from 'vue-i18n'

export function useXoProxyUpgrade(rawProxies: MaybeRefOrGetter<FrontXoProxy[]>) {
  const proxies = toComputed(rawProxies)

  const { t } = useI18n()

  const {
    run: runUpgrade,
    canRun: canUpgrade,
    isRunning: isUpgrading,
    errorMessage: upgradeErrorMessage,
  } = useXoProxyUpgradeJob(proxies, {})

  const proxiesWithRunningJobs = ref<FrontXoProxy[]>([])

  const { run: runUpgradeAnyway } = useXoProxyUpgradeJob(proxiesWithRunningJobs, { ignoreRunningJobs: true })

  const { open: openRunningJobsModal } = useOverlay({
    component: () => import('@/modules/proxy/components/modal/ProxyConfirmModal.vue'),
    events: {
      onConfirm: () => runUpgradeAnyway({ detached: true }),
      onCancel: true,
    },
  })

  function upgrade() {
    const upgradedProxies = proxies.value

    runUpgrade({
      detached: true,
      onSuccess: results => {
        proxiesWithRunningJobs.value = upgradedProxies.filter((_, index) => {
          const result = results[index]

          return result.status === 'fulfilled' && result.value.hasRunningBackupJobs
        })

        if (proxiesWithRunningJobs.value.length === 0) {
          return
        }

        openRunningJobsModal({
          props: {
            accent: 'warning',
            icon: 'status:warning-picto',
            title: t('modal:proxy-running-jobs-title', getProxiesModalTextArgs(proxiesWithRunningJobs.value)),
            description: t('modal:proxy-running-jobs-message'),
            confirmLabel: t('action:upgrade-anyway'),
          },
        })
      },
    })
  }

  const { open: openUpgradeModal } = useOverlay({
    component: () => import('@/modules/proxy/components/modal/ProxyConfirmModal.vue'),
    events: {
      onConfirm: upgrade,
      onCancel: true,
    },
  })

  const upgradeAction = computed(
    (): LeafActionItem => ({
      label: t('action:upgrade'),
      icon: 'fa:arrow-up',
      onClick: () =>
        openUpgradeModal({
          props: {
            accent: 'info',
            icon: 'status:info-picto',
            title: t('modal:proxy-upgrade-title', getProxiesModalTextArgs(proxies.value)),
            description: t('modal:proxy-upgrade-message', { n: proxies.value.length }),
            confirmLabel: t('action:upgrade'),
          },
        }),
      disabled: !canUpgrade.value,
      busy: isUpgrading.value,
      hint: upgradeErrorMessage.value,
    })
  )

  return {
    upgradeAction,
  }
}
