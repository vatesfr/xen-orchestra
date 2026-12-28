import { VDF_QUARANTINE_TAG } from '@/modules/vdf/types.ts'
import { isVdfTag } from '@/modules/vdf/utils/vdf-group-tags.util.ts'
import { ApiError } from '@/shared/error/api.error.ts'
import type { TagSelectChanges } from '@core/components/tag-select/VtsTagSelect.vue'
import { useOverlay } from '@core/packages/overlay/use-overlay.ts'
import { useI18n } from 'vue-i18n'

function getErrorMessage(error: unknown) {
  const reason = error instanceof ApiError ? (error.cause?.data as { reason?: unknown } | undefined)?.reason : undefined

  return typeof reason === 'string' ? reason : error instanceof Error ? error.message : String(error)
}

export function useVmSpecialTagModal() {
  const { t } = useI18n()

  const { open } = useOverlay({
    component: () => import('@/modules/vm/components/tags/VmSpecialTagModal.vue'),
    events: { onConfirm: true, onCancel: true },
  })

  function getWarning(tag: string, change: 'add' | 'remove') {
    if (tag === VDF_QUARANTINE_TAG) {
      return change === 'add'
        ? { title: t('vm-tag:quarantine-vm?'), description: t('vm-tag:quarantine-add-description', { tag }) }
        : { title: t('vm-tag:lift-quarantine?'), description: t('vm-tag:quarantine-remove-description', { tag }) }
    }

    return {
      title: change === 'add' ? t('vm-tag:add-firewall-tag?', { tag }) : t('vm-tag:remove-firewall-tag?', { tag }),
      description: t('vm-tag:firewall-tag-description', { tag }),
    }
  }

  // Confirm all the firewall changes together before saving any part of the edit.
  async function confirmTagChanges({ added, removed }: TagSelectChanges) {
    const warnings = [
      ...added.filter(isVdfTag).map(tag => getWarning(tag, 'add')),
      ...removed.filter(isVdfTag).map(tag => getWarning(tag, 'remove')),
    ]

    return warnings.length === 0 || (await open({ props: { warnings } })).event === 'onConfirm'
  }

  const { open: openError } = useOverlay({
    component: () => import('@/modules/vm/components/tags/VmTagErrorModal.vue'),
    events: { onConfirm: true },
  })

  // vm.edit-tags settles all additions then removals, in input order.
  function showTagErrors({ added, removed }: TagSelectChanges, results: PromiseSettledResult<unknown>[]) {
    const errors = results.flatMap((result, index) => {
      if (result.status !== 'rejected') {
        return []
      }

      const title =
        index < added.length
          ? t('vm-tag:add-failed', { tag: added[index] })
          : t('vm-tag:remove-failed', { tag: removed[index - added.length] })

      return [{ title, description: getErrorMessage(result.reason) }]
    })

    if (errors.length > 0) {
      void openError({ props: { errors } })
    }
  }

  return { confirmTagChanges, showTagErrors }
}
