import type { FrontXoProxy } from '@/modules/proxy/remote-resources/use-xo-proxy-collection.ts'
import { useXoProxyHealth } from '@/modules/proxy/remote-resources/use-xo-proxy-health.ts'
import { useXoProxyUpdaterState } from '@/modules/proxy/remote-resources/use-xo-proxy-updater-state.ts'
import type { InfoAccent } from '@core/components/ui/info/UiInfo.vue'
import type { TagAccent } from '@core/components/ui/tag/UiTag.vue'
import { type IconName, objectIcon } from '@core/icons'
import { toComputed } from '@core/utils/to-computed.util.ts'
import { computed, type MaybeRefOrGetter } from 'vue'
import { useI18n } from 'vue-i18n'

type ProxyUpdatesState = 'checking' | 'unreachable' | 'upgrade-available' | 'up-to-date' | 'not-registered' | 'unknown'

const UP_TO_DATE_STATES = new Set(['xoa-up-to-date', 'xoa-upgraded', 'updater-upgraded', 'installer-upgraded'])

export function useXoProxyStatus(rawProxy: MaybeRefOrGetter<FrontXoProxy>) {
  const proxy = toComputed(rawProxy)

  const { t } = useI18n()

  const { isProxyHealthReady, hasProxyHealthError, isProxyHealthFetching, reloadProxyHealth } = useXoProxyHealth(
    {},
    () => proxy.value.id
  )

  const { proxyUpdaterState, isProxyUpdaterStateReady, hasProxyUpdaterStateError } = useXoProxyUpdaterState(
    {},
    () => proxy.value.id
  )

  const health = computed((): { label: string; accent: InfoAccent } => {
    if (hasProxyHealthError.value) {
      return { label: t('status:unreachable'), accent: 'danger' }
    }

    if (isProxyHealthReady.value) {
      return { label: t('status:reachable'), accent: 'success' }
    }

    return { label: t('status:checking'), accent: 'muted' }
  })

  const proxyIcon = computed((): IconName => {
    if (hasProxyHealthError.value) {
      return objectIcon('proxy', 'disconnected')
    }

    if (isProxyHealthReady.value) {
      return objectIcon('proxy', 'connected')
    }

    return 'object:proxy'
  })

  const updatesState = computed((): ProxyUpdatesState => {
    if (hasProxyHealthError.value) {
      return 'unreachable'
    }

    if (hasProxyUpdaterStateError.value) {
      return 'unknown'
    }

    const state = proxyUpdaterState.value?.state

    if (!isProxyUpdaterStateReady.value || state === undefined) {
      return 'checking'
    }

    if (state.endsWith('-upgrade-needed')) {
      return 'upgrade-available'
    }

    if (UP_TO_DATE_STATES.has(state)) {
      return 'up-to-date'
    }

    if (state === 'register-needed') {
      return 'not-registered'
    }

    return 'unknown'
  })

  const isUpgradeAvailable = computed(() => updatesState.value === 'upgrade-available')

  const updates = computed((): { label: string; accent: TagAccent; icon?: IconName } => {
    switch (updatesState.value) {
      case 'upgrade-available':
        return { label: t('upgrade-available'), accent: 'info', icon: 'action:download' }
      case 'up-to-date':
        return { label: t('up-to-date'), accent: 'success', icon: 'fa:check' }
      case 'not-registered':
        return { label: t('not-registered'), accent: 'warning', icon: 'fa:lock' }
      case 'checking':
        return { label: t('status:checking'), accent: 'muted' }
      default:
        return { label: t('unknown'), accent: 'muted' }
    }
  })

  const updatesMessage = computed(() => proxyUpdaterState.value?.message)

  return {
    health,
    proxyIcon,
    updates,
    updatesState,
    isUpgradeAvailable,
    updatesMessage,
    isProxyHealthFetching,
    reloadProxyHealth,
  }
}
