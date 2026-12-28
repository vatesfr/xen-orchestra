import { useXoCurrentUser } from '@/modules/user/remote-resources/use-xo-current-user.ts'
import { hasVdfLockKey, type VdfVifLock } from '@/modules/vdf/utils/vdf-locking.util.ts'
import { useXoVifCollection } from '@/modules/vif/remote-resources/use-xo-vif-collection.ts'
import { fetchPost } from '@/shared/utils/fetch.util.ts'
import { computed, onBeforeUnmount, shallowRef } from 'vue'
import { useI18n } from 'vue-i18n'

export type LockContext = {
  vifId: string
  networkId: string
  vmId: string
  poolId?: string
  lock?: VdfVifLock
}

type LockRights = {
  id: string
  networkId: string
  vmId: string
  poolId: string
  mode: string
  requested: boolean
  ipv4: boolean
  ipv6: boolean
  lockingMode: boolean
  vdf: boolean
}

export type LockRoute = 'xapi' | 'relock' | 'vdf' | 'unlock'
export type LockRestriction = (target: LockContext, route: LockRoute) => string | undefined

// Neither the legacy operate ACLs nor arbitrary RBAC selectors are
// decidable from the projected VIFs in XO 6. Look them up per dialog.
export function useVdfLockRights() {
  const { t } = useI18n()
  const { currentUser } = useXoCurrentUser()
  let disposed = false
  onBeforeUnmount(() => {
    disposed = true
  })
  const { vifs, hasVifFetchError } = useXoVifCollection()
  const byId = computed(() => new Map<string, (typeof vifs.value)[number]>(vifs.value.map(vif => [vif.id, vif])))

  return (targets: LockContext[]) => {
    const userId = currentUser.value?.id
    const rights = shallowRef<Map<string, LockRights>>()

    async function refresh() {
      const next = new Map<string, LockRights>()
      try {
        for (let i = 0; i < targets.length; i += 500) {
          const ids = targets.slice(i, i + 500).map(target => target.vifId)
          const response = await fetchPost<{ vifs: LockRights[] }>('plugins/vdf/vifs/actions/check_locking', { ids })
          for (const row of response.vifs) {
            next.set(row.id, row)
          }
        }
        rights.value = next
      } catch {
        rights.value = undefined
      }
    }

    const restriction: LockRestriction = (target, route) => {
      if (disposed || !userId || userId !== currentUser.value?.id || !rights.value || hasVifFetchError.value) {
        return t('firewall:lock:rights:unknown')
      }
      const row = rights.value.get(target.vifId)
      const vif = byId.value.get(target.vifId)
      if (
        !vif ||
        !row ||
        vif.$network !== target.networkId ||
        row.networkId !== target.networkId ||
        vif.$pool !== target.poolId ||
        row.poolId !== target.poolId ||
        vif.$VM !== target.vmId ||
        row.vmId !== target.vmId ||
        row.mode !== vif.lockingMode ||
        row.requested !== hasVdfLockKey(vif) ||
        (route === 'relock') !== (row.mode === 'locked') ||
        (route === 'unlock' && !row.requested) ||
        (route === 'vdf' && row.requested !== (target.lock === 'vdf' || target.lock === 'vdf-unenforced')) ||
        (route === 'xapi' && row.requested) ||
        (route !== 'unlock' && row.mode === 'disabled')
      ) {
        return t('firewall:lock:rights:changed')
      }

      if (route === 'vdf' || route === 'unlock') {
        return row.vdf === true ? undefined : t('firewall:lock:rights:vdf')
      }
      if (row.ipv4 !== true || row.ipv6 !== true) {
        return t('firewall:lock:rights:addresses')
      }
      if (route === 'xapi' && row.lockingMode !== true) {
        return t('firewall:lock:rights:mode')
      }
    }

    return { refresh, restriction }
  }
}
