import { xoVmArg } from '@/modules/vm/jobs/xo-vm-args.ts'
import type { FrontXoVm } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import { fetchPatch } from '@/shared/utils/fetch.util.ts'
import { defineJob, defineJobArg, JobError, JobRunningError } from '@core/packages/job'
import { useI18n } from 'vue-i18n'

export type EditVmPayload = {
  nameLabel?: string
  nameDescription?: string
  tags?: string[]
}

const payloadArg = defineJobArg<EditVmPayload>({
  identify: false,
  toArray: false,
})

export const useXoVmEditJob = defineJob('vm.edit', [xoVmArg, payloadArg], () => {
  const { t } = useI18n()

  return {
    async run(vm: FrontXoVm, payload: EditVmPayload) {
      await fetchPatch(`vms/${vm.id}`, payload)
    },

    validate(isRunning, vm: FrontXoVm | undefined, payload: EditVmPayload | undefined) {
      if (vm === undefined) {
        throw new JobError(t('job:vm-edit:missing-vm'))
      }

      if (isRunning) {
        throw new JobRunningError(t('job:edit:in-progress'))
      }

      // The payload only exists once the edit drawer is confirmed
      if (payload === undefined) {
        return
      }

      if (payload.nameLabel === '') {
        throw new JobError(t('job:arg:name-required'))
      }
    },
  }
})
