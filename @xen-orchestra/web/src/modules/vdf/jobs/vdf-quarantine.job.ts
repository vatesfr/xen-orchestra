import { useVdfTagPrivileges } from '@/modules/vdf/composables/vdf-tag-privileges.composable.ts'
import { vdfTagPresentArg } from '@/modules/vdf/jobs/vdf-args.ts'
import { useVdfInfo } from '@/modules/vdf/remote-resources/use-vdf-info.ts'
import { VDF_QUARANTINE_TAG } from '@/modules/vdf/types.ts'
import { type FrontXoVm, useXoVmCollection } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import { ApiError } from '@/shared/error/api.error.ts'
import { fetchDelete, fetchPost, fetchPut } from '@/shared/utils/fetch.util.ts'
import { defineJob, defineJobArg, JobError, JobRestrictedError, JobRunningError } from '@core/packages/job'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

export type QuarantineTarget = {
  vm: FrontXoVm
  // The pool and plugin operation shown at confirmation time.
  poolId: string
  mode: 'dedicated' | 'tags'
  lock?: string
}

const targetsArg = defineJobArg({ identify: ({ vm }: QuarantineTarget) => vm.id, toArray: true })

export const useVdfQuarantineJob = defineJob('vdf.quarantine', [targetsArg, vdfTagPresentArg], () => {
  const { t } = useI18n()
  const { quarantineMode } = useVdfInfo()
  const { getVmById } = useXoVmCollection({ isEnabled: computed(() => quarantineMode.value === 'tags') })
  const { tagUpdateLock } = useVdfTagPrivileges()

  function restriction({ vm, poolId, mode, lock }: QuarantineTarget) {
    if (mode !== quarantineMode.value) {
      return t('firewall:gate:disabled')
    }

    // The old tag API cannot pin the pool. Re-read the VM in case an
    // inventory event replaced the original object during confirmation.
    const current = mode === 'tags' ? getVmById(vm.id) : vm
    if (current === undefined || poolId !== current.$pool) {
      return t('firewall:vm:quarantine:moved')
    }

    return lock ?? (mode === 'tags' ? tagUpdateLock(current) : undefined)
  }

  async function update(target: QuarantineTarget, quarantined: boolean) {
    const reason = restriction(target)
    if (reason !== undefined) {
      throw new JobRestrictedError(reason)
    }

    const { vm, poolId, mode } = target
    // Older plugins only. Never retry a rejected plugin action through the tag API.
    if (mode === 'tags') {
      const path = `vms/${vm.id}/tags/${encodeURIComponent(VDF_QUARANTINE_TAG)}`
      return quarantined ? fetchPut<void>(path) : fetchDelete(path)
    }

    await fetchPost(`plugins/vdf/pools/${poolId}/actions/set_quarantine`, { vm: vm.id, quarantined })
  }

  return {
    async run(targets, quarantined) {
      const results = await Promise.allSettled(targets.map(target => update(target, quarantined)))
      const failures = results.flatMap((result, index) => {
        if (result.status === 'fulfilled') {
          return []
        }

        const { vm, poolId } = targets[index]
        const reason = result.reason
        const error =
          reason instanceof ApiError && typeof reason.cause?.error === 'string'
            ? reason.cause.error
            : reason instanceof Error
              ? reason.message
              : String(reason)

        return [t('firewall:vm:quarantine:error', { vm: vm.name_label, pool: poolId, error })]
      })

      if (failures.length > 0) {
        throw new JobError(failures.join('\n'))
      }
    },
    validate(isRunning, targets, quarantined) {
      if (isRunning) {
        throw new JobRunningError(t('firewall:vm:quarantine:in-progress'))
      }

      if (targets.length === 0 || quarantined === undefined) {
        throw new JobError(t('job:arg:missing-payload'))
      }

      const errors = targets.map(restriction)
      if (errors.every(error => error !== undefined)) {
        throw new JobRestrictedError(
          errors
            .map((error, index) =>
              t('firewall:vm:quarantine:error', {
                vm: targets[index].vm.name_label,
                pool: targets[index].poolId,
                error,
              })
            )
            .join('\n')
        )
      }
    },
  }
})
