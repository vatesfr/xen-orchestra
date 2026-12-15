import { useBackupJobScopeTypeOptions } from '@/modules/backup-job/composables/use-backup-job-scope-type-options.composable.ts'
import type { FrontXoVmBackupJob } from '@/modules/backup-job/remote-resources/use-xo-backup-job-collection.ts'
import type { BackupJobScopeType } from '@/modules/backup-job/types/backup-job-form.type.ts'
import {
  ALL_EXPRESSION,
  formatContextExpressionQuery,
  VM_EXPRESSION_KEY,
} from '@/modules/backup-job/utils/backup-job-expression-context.util.ts'
import { filterByQuery } from '@/modules/backup-job/utils/filter-by-query.util.ts'
import { isBackupJobVmsSmartMode } from '@/modules/backup-job/utils/xo-backup-job.util.ts'
import { useXoPoolCollection } from '@/modules/pool/remote-resources/use-xo-pool-collection.ts'
import { useXoVmCollection, type FrontXoVm } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import { vmContainsNoBakTag } from '@/modules/vm/utils/xo-vm.util.ts'
import { destructSmartPattern } from '@/shared/utils/pattern.util.ts'
import { toComputed } from '@core/utils/to-computed.util.ts'
import { extractIdsFromSimplePattern } from '@xen-orchestra/backups/extractIdsFromSimplePattern.mjs'
import * as ValueMatcher from 'value-matcher'
import { computed, type MaybeRefOrGetter } from 'vue'
import { useI18n } from 'vue-i18n'

export function useXoBackedUpVmsUtils(rawBackedUpVmsConfig: MaybeRefOrGetter<FrontXoVmBackupJob['vms']>) {
  const { getPoolsByIds } = useXoPoolCollection()
  const { getVmsByIds, vms } = useXoVmCollection()
  const { t } = useI18n()
  const { getScopeTypeLabel } = useBackupJobScopeTypeOptions(() => t('all-objects-vms'))

  const backedUpVmsConfig = toComputed(rawBackedUpVmsConfig)

  const vmsExpression = computed(() => {
    const config: unknown = backedUpVmsConfig.value

    return typeof config === 'string' ? config : undefined
  })

  const backedUpVmsExpression = computed(() =>
    vmsExpression.value !== undefined ? formatContextExpressionQuery(VM_EXPRESSION_KEY, vmsExpression.value) : undefined
  )

  const backedUpVms = computed(() => {
    if (vmsExpression.value !== undefined) {
      return filterByQuery(vms.value, vmsExpression.value, vm => ({ [VM_EXPRESSION_KEY]: vm })).filter(
        vm => !vmContainsNoBakTag(vm)
      )
    }

    if (isBackupJobVmsSmartMode(backedUpVmsConfig.value)) {
      const predicate = ValueMatcher.createPredicate(backedUpVmsConfig.value)

      return vms.value.filter(vm => predicate(vm) && !vmContainsNoBakTag(vm))
    }

    return getVmsByIds(extractIdsFromSimplePattern<FrontXoVm['id']>(backedUpVmsConfig.value))
  })

  const backedUpVmsCount = computed(() => backedUpVms.value.length)

  const selectionType = computed((): BackupJobScopeType => {
    if (vmsExpression.value !== undefined) {
      return vmsExpression.value === ALL_EXPRESSION ? 'all' : 'smart'
    }

    if (isBackupJobVmsSmartMode(backedUpVmsConfig.value)) {
      const { $pool, tags, power_state } = backedUpVmsConfig.value

      return $pool === undefined && tags === undefined && power_state === undefined ? 'all' : 'smart'
    }

    return 'manual'
  })

  const selectionTypeLabel = computed(() => getScopeTypeLabel(selectionType.value))

  const hasSmartModeCriteria = computed(
    () => isBackupJobVmsSmartMode(backedUpVmsConfig.value) && selectionType.value === 'smart'
  )

  const smartModePools = computed(() => {
    if (!isBackupJobVmsSmartMode(backedUpVmsConfig.value) || backedUpVmsConfig.value.$pool === undefined) {
      return undefined
    }

    const poolIds = destructSmartPattern(backedUpVmsConfig.value.$pool)

    return {
      included: getPoolsByIds(poolIds.values),
      excluded: getPoolsByIds(poolIds.notValues),
    }
  })

  const smartModeTags = computed(() => {
    if (!isBackupJobVmsSmartMode(backedUpVmsConfig.value) || backedUpVmsConfig.value.tags === undefined) {
      return undefined
    }

    const tags = destructSmartPattern(backedUpVmsConfig.value.tags)

    return {
      included: tags.values.flat(),
      excluded: [...tags.notValues.flat(), 'xo:no-bak'],
    }
  })

  const smartModePowerState = computed(() =>
    isBackupJobVmsSmartMode(backedUpVmsConfig.value) ? backedUpVmsConfig.value.power_state : undefined
  )

  return {
    backedUpVms,
    backedUpVmsCount,
    backedUpVmsExpression,
    hasSmartModeCriteria,
    selectionType,
    selectionTypeLabel,
    smartModePools,
    smartModePowerState,
    smartModeTags,
  }
}
