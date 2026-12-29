import {
  VDF_QUARANTINE_TAG,
  type VdfDocument,
  type VdfHostState,
  type VdfHostStatusDocument,
} from '@/modules/vdf/types.ts'
import { isMonitored } from '@/modules/vdf/utils/vdf-monitor.util.ts'
import { groupNetworks, isOnNetworks, VDF_UNPROTECTED_TAG } from '@/modules/vdf/utils/vdf-networks.util.ts'
import { isVmInGroup } from '@/modules/vdf/utils/vdf-policy.util.ts'

export type CoverageHost = { host: { name_label: string }; state: VdfHostState; status?: VdfHostStatusDocument }

export function coverageIntent(document: VdfDocument, tags: string[], netTags: string[] | undefined, names?: string[]) {
  if (netTags === undefined) return 'unknown'
  if (tags.includes(VDF_QUARANTINE_TAG)) return 'quarantine'
  if (netTags.includes(VDF_UNPROTECTED_TAG)) return 'excluded'
  let monitor = false
  let enforce = false
  for (const policy of document.policies) {
    const group = document.groups[policy.appliedTo]
    if (isOnNetworks(netTags, groupNetworks(group)) && isVmInGroup(tags, group, [netTags])) {
      names?.push(policy.name)
      if (!isMonitored(policy)) enforce = true
      else monitor = true
    }
  }
  return enforce ? 'enforce' : monitor ? 'monitor' : 'none'
}

// A host receipt alone says nothing about a particular VIF.
export function coverageEvidence(host: CoverageHost | undefined, revision: string | undefined) {
  const status = host?.status
  const guarded = new Set(Array.isArray(status?.guardedVifs) ? status.guardedVifs : [])
  return (id: string) => {
    if (!host || !status) return 'unknown'
    if (host.state !== 'up-to-date') return host.state
    if (status.applying || status.handoffWaiting) return 'pending'
    if (status.errors?.length || status.shadowed?.some(item => item.vif === id)) return 'error'
    if (!revision) return 'unverified'
    if (status.desiredRevision !== revision || status.appliedRevision !== revision) return 'pending'
    if (!guarded.has(id)) return status.guardedMore ? 'partial' : 'unverified'
    return 'confirmed'
  }
}
