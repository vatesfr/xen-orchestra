import type { FrontXoNetwork } from '@/modules/network/remote-resources/use-xo-network-collection.ts'
import { useVdfTagPrivileges } from '@/modules/vdf/composables/vdf-tag-privileges.composable.ts'
import type { FrontXoVm } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import { fetchDelete, fetchPut } from '@/shared/utils/fetch.util.ts'
import { JobError, JobRestrictedError, JobRunningError } from '@core/packages/job'
import { useI18n } from 'vue-i18n'

type TagTarget = FrontXoVm | FrontXoNetwork

function changedTargets(objects: TagTarget[], tag: string, present: boolean) {
  return objects.filter(object => object.tags.includes(tag) !== present)
}

export function useVdfTagJob() {
  const { t } = useI18n()
  const { isTagUpdateRestricted } = useVdfTagPrivileges()

  return {
    async run(objects: TagTarget[], tag: string, present: boolean) {
      const targets = changedTargets(objects, tag, present)

      // In a mixed selection, apply each permitted change and report each failure by name.
      const results = await Promise.allSettled(
        targets.map(async target => {
          if (isTagUpdateRestricted(target)) {
            throw new JobRestrictedError(t('permission-required'))
          }

          const path = `${target.type === 'VM' ? 'vms' : 'networks'}/${target.id}/tags/${encodeURIComponent(tag)}`

          return present ? fetchPut<void>(path) : fetchDelete(path)
        })
      )

      const failures = results.flatMap((result, index) => {
        if (result.status === 'fulfilled') {
          return []
        }

        const target = targets[index]
        const error = result.reason instanceof Error ? result.reason.message : String(result.reason)

        return target.type === 'VM'
          ? [t('firewall:tags:vm-error', { vm: target.name_label, error })]
          : [t('firewall:tags:network-error', { network: target.name_label, error })]
      })

      if (failures.length > 0) {
        throw new Error(failures.join('\n'))
      }
    },

    validate(isRunning: boolean, objects: TagTarget[], tag?: string, present?: boolean) {
      if (isRunning) {
        throw new JobRunningError(t('firewall:tags:in-progress'))
      }

      if (objects.length === 0 || !tag || present === undefined) {
        throw new JobError(t('job:arg:missing-payload'))
      }

      const targets = changedTargets(objects, tag, present)

      if (targets.length > 0 && targets.every(isTagUpdateRestricted)) {
        throw new JobRestrictedError(t('permission-required'))
      }
    },
  }
}
