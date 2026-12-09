import { useXoTrafficRuleDeleteJob } from '@/modules/traffic-rules/jobs/xo-traffic-rule-delete.job.ts'
import { useDeleteModal } from '@core/composables/modals/use-delete-modal.ts'
import { toComputed } from '@core/utils/to-computed.util.ts'
import type { TrafficRule } from '@vates/types'
import type { MaybeRefOrGetter } from 'vue'
import { useI18n } from 'vue-i18n'

export function useTrafficRuleDelete(rawRules: MaybeRefOrGetter<TrafficRule[]>) {
  const rules = toComputed(rawRules)

  const { t } = useI18n()

  const {
    run,
    canRun: canDeleteTrafficRules,
    isRunning: isDeletingTrafficRules,
    errorMessage: deleteTrafficRulesErrorMessage,
    isRestricted: isDeleteTrafficRulesRestricted,
  } = useXoTrafficRuleDeleteJob(rules)

  const { open } = useDeleteModal()

  function deleteTrafficRules() {
    const count = rules.value.length

    return open({
      props: {
        subject: t('n-traffic-rules', { n: count }),
        description: t('traffic-rule-delete-warning'),
        confirmLabel: t('action:delete-n-traffic-rules', { n: count }),
      },
      events: {
        onConfirm: () => run({ detached: true }),
      },
    })
  }

  return {
    deleteTrafficRules,
    canDeleteTrafficRules,
    isDeletingTrafficRules,
    deleteTrafficRulesErrorMessage,
    isDeleteTrafficRulesRestricted,
  }
}
