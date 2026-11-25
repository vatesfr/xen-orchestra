import type { FrontXoProxy } from '@/modules/proxy/remote-resources/use-xo-proxy-collection.ts'
import { useXoProxyHealth } from '@/modules/proxy/remote-resources/use-xo-proxy-health.ts'
import { useXoProxyUpdaterState } from '@/modules/proxy/remote-resources/use-xo-proxy-updater-state.ts'
import type { InfoAccent } from '@core/components/ui/info/UiInfo.vue'
import type { TagAccent } from '@core/components/ui/tag/UiTag.vue'
import { toComputed } from '@core/utils/to-computed.util.ts'
import { computed, type MaybeRefOrGetter } from 'vue'
import { useI18n } from 'vue-i18n'

// same states as XO 5 (`xo-web/src/xo-app/proxies/index.js`)
const UP_TO_DATE_STATES = new Set(['xoa-up-to-date', 'xoa-upgraded', 'updater-upgraded', 'installer-upgraded'])

export function useXoProxyStatus(rawProxy: MaybeRefOrGetter<FrontXoProxy>) {
  const proxy = toComputed(rawProxy)

  const { t } = useI18n()

  const { isProxyHealthReady, hasProxyHealthError, reloadProxyHealth } = useXoProxyHealth({}, () => proxy.value.id)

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

  const updates = computed((): { label: string; accent: TagAccent } => {
    if (hasProxyUpdaterStateError.value) {
      return { label: t('unknown'), accent: 'muted' }
    }

    const state = proxyUpdaterState.value?.state

    if (!isProxyUpdaterStateReady.value || state === undefined) {
      return { label: t('status:checking'), accent: 'muted' }
    }

    if (state.endsWith('-upgrade-needed')) {
      return { label: t('upgrade-available'), accent: 'warning' }
    }

    if (UP_TO_DATE_STATES.has(state)) {
      return { label: t('up-to-date'), accent: 'success' }
    }

    if (state === 'register-needed') {
      return { label: t('not-registered'), accent: 'info' }
    }

    return { label: t('unknown'), accent: 'muted' }
  })

  const updatesMessage = computed(() => proxyUpdaterState.value?.message)

  return { health, updates, updatesMessage, reloadProxyHealth }
}
