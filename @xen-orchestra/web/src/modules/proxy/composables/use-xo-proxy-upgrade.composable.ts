import { useXoProxyActionModal } from '@/modules/proxy/composables/use-xo-proxy-action-modal.composable.ts'
import { useXoProxyUpgradeJob } from '@/modules/proxy/jobs/xo-proxy-upgrade.job.ts'
import type { FrontXoProxy } from '@/modules/proxy/remote-resources/use-xo-proxy-collection.ts'
import type { LeafActionItem } from '@core/components/menu/VtsActionsMenu.vue'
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

  const { openProxyActionModal } = useXoProxyActionModal()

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

        openProxyActionModal('upgrade-anyway', proxiesWithRunningJobs.value, () => runUpgradeAnyway({ detached: true }))
      },
    })
  }

  const upgradeAction = computed(
    (): LeafActionItem => ({
      label: t('action:upgrade'),
      icon: 'action:download',
      onClick: () => openProxyActionModal('upgrade', proxies.value, upgrade),
      disabled: !canUpgrade.value,
      busy: isUpgrading.value,
      hint: upgradeErrorMessage.value,
    })
  )

  return {
    upgradeAction,
  }
}
