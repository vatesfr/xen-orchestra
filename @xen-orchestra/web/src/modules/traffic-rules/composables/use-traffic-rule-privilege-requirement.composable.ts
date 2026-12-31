import {
  type FrontXoNetwork,
  networkFields,
  useXoNetworkCollection,
} from '@/modules/network/remote-resources/use-xo-network-collection.ts'
import { type FrontXoVif, useXoVifCollection, vifFields } from '@/modules/vif/remote-resources/use-xo-vif-collection.ts'
import { useJobPrivilegeRequirement } from '@/shared/composables/job-privilege-requirement.composable.ts'
import type { TrafficRule } from '@vates/types'

export function useTrafficRulePrivilegeRequirement() {
  const { getNetworksByIds } = useXoNetworkCollection()

  const { getVifsByIds } = useXoVifCollection()

  const { requirePrivilege } = useJobPrivilegeRequirement()

  function requireTrafficRulesPrivilege(rules: TrafficRule[]) {
    const networkIds: FrontXoNetwork['id'][] = []

    const vifIds: FrontXoVif['id'][] = []

    for (const rule of rules) {
      if (rule.type === 'network') {
        networkIds.push(rule.sourceId)
      } else {
        vifIds.push(rule.sourceId)
      }
    }

    requirePrivilege({
      resource: 'network',
      action: 'update:other_config',
      objects: getNetworksByIds(networkIds),
      knownFields: networkFields,
    })

    requirePrivilege({
      resource: 'vif',
      action: 'update:other_config',
      objects: getVifsByIds(vifIds),
      knownFields: vifFields,
    })
  }

  return { requireTrafficRulesPrivilege }
}
