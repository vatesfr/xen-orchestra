import { useVdfAvailability } from '@/modules/vdf/composables/vdf-availability.composable.ts'
import { useVdfPublishedPolicy } from '@/modules/vdf/remote-resources/use-vdf-published-policy.ts'
import {
  firewallActionsForTag,
  firewallRightsOf,
  missingFirewallAction,
  type VdfFirewallAction,
} from '@/modules/vdf/utils/vdf-rights.util.ts'
import { computed, type MaybeRefOrGetter, toValue } from 'vue'
import { useI18n } from 'vue-i18n'

/**
 * The one place the interface asks what the current user may do with a
 * pool's firewall (vdf#141): every firewall control follows `can(action)`,
 * hidden or disabled with `lockReason(action)`.
 *
 * The rights come from the plugin's GET pools/{id}/policy, which xo-server
 * decides (hasFirewallRight: XO administrators, the RBAC `firewall`
 * privileges on the pool, the legacy ACLs that count as them). Wait for
 * that answer before showing the pool page or offering quarantine.
 *
 * useCurrentUserPrivileges().maybeCan checks RBAC only. Keep the server's
 * decision for firewall actions because legacy pool ACLs still count.
 */
export function useVdfFirewallRights(poolId: MaybeRefOrGetter<string | undefined>) {
  const { t } = useI18n()

  const { isVdfEnabled } = useVdfAvailability()

  const enabled = computed(() => isVdfEnabled.value && toValue(poolId) !== undefined)
  const { publishedPolicy, publishedPolicyError } = useVdfPublishedPolicy(
    { isEnabled: enabled },
    () => toValue(poolId) ?? ''
  )

  const rights = computed(() =>
    enabled.value ? firewallRightsOf(publishedPolicy.value, publishedPolicyError.value) : undefined
  )

  const isPending = computed(() => enabled.value && !publishedPolicy.value && !publishedPolicyError.value)
  const isUnavailable = computed(() => {
    const error = publishedPolicyError.value
    return enabled.value && error !== undefined && !('status' in error && error.status === 403)
  })

  // Keep the generic tag editor usable without the plugin. Quarantine and
  // its acknowledgment, however, need an explicit, current pool decision.
  function can(action: VdfFirewallAction) {
    if (action.startsWith('quarantine:')) {
      return !isUnavailable.value && rights.value?.read === true && rights.value[action] === true
    }
    return rights.value?.[action] !== false
  }

  // the right in plain words
  const rightLabel = (action: VdfFirewallAction) => t(`firewall:right:${action}`)

  // why the user can't do it, naming the right, if they can't
  function lockReason(action: VdfFirewallAction) {
    if (can(action)) {
      return
    }

    if (isPending.value || isUnavailable.value) {
      return t(isPending.value ? 'loading' : 'firewall:error:unreachable')
    }

    return t('firewall:requires-right', { right: rightLabel(rights.value?.read === false ? 'read' : action) })
  }

  // the first right adding or removing this `vdf:` tag takes that the user lacks
  const missingForTag = (tag: string, change: 'add' | 'remove', objectType: 'VM' | 'network' = 'VM') =>
    missingFirewallAction(rights.value, firewallActionsForTag(change, tag, objectType))

  return { rights, isPending, isUnavailable, can, rightLabel, lockReason, missingForTag }
}
