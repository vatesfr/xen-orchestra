import { useXoHostCollection } from '@/modules/host/remote-resources/use-xo-host-collection.ts'
import { useVdfPlacementOverride } from '@/modules/vdf/composables/vdf-placement.composable.ts'
import { useVmMigrationHosts } from '@/modules/vm/composables/use-vm-migration-hosts.composable.ts'
import type { VmMigratePayload } from '@/modules/vm/form/migrate/use-vm-migrate-form.ts'
import { xoVmArg } from '@/modules/vm/jobs/xo-vm-args.ts'
import { type FrontXoVm, vmFields } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import { isVmMigrationBlocked, isVmOperationPending, MIGRATION_OPERATIONS } from '@/modules/vm/utils/xo-vm.util.ts'
import { useJobPrivilegeRequirement } from '@/shared/composables/job-privilege-requirement.composable.ts'
import { useXoTaskUtils } from '@/shared/composables/xo-task-utils.composable.ts'
import { fetchPost } from '@/shared/utils/fetch.util.ts'
import { defineJob, defineJobArg, JobError, JobRestrictedError, JobRunningError } from '@core/packages/job'
import { VM_POWER_STATE, type XoTask } from '@vates/types'
import { useI18n } from 'vue-i18n'

const xoVmMigratePayloadArg = defineJobArg<VmMigratePayload | undefined>({
  identify: false,
  toArray: false,
})

export const useXoVmMigrateJob = defineJob('vm.migrate', [xoVmArg, xoVmMigratePayloadArg], () => {
  const { t } = useI18n()
  const { monitorTask } = useXoTaskUtils()
  const { getHostById } = useXoHostCollection()
  const { requirePrivilege } = useJobPrivilegeRequirement()
  const { areMigrationHostsRestricted } = useVmMigrationHosts()
  const { placeWithOverride } = useVdfPlacementOverride()

  return {
    async run(vm: FrontXoVm, payload: VmMigratePayload | undefined) {
      if (payload === undefined) {
        throw new JobError(t('job:vm-migrate:missing-host'))
      }

      // Keep the destination and network mappings fixed while the user decides.
      const vmId = vm.id
      const request = {
        ...payload,
        ...(payload.networkIdByVifId && { networkIdByVifId: { ...payload.networkIdByVifId } }),
        ...(payload.srIdByVdiId && { srIdByVdiId: { ...payload.srIdByVdiId } }),
      }
      const { taskId } = await placeWithOverride(
        { operation: 'migrate', vmId, hostId: request.hostId },
        bypassFirewallCheck =>
          fetchPost<{ taskId: XoTask['id'] }>(
            `vms/${vmId}/actions/migrate`,
            bypassFirewallCheck ? { ...request, bypassFirewallCheck } : request
          )
      )

      await monitorTask(taskId)
    },

    validate: (isRunning, vm: FrontXoVm | undefined, payload: VmMigratePayload | undefined) => {
      if (isRunning) {
        throw new JobRunningError(t('job:vm-migrate:in-progress'))
      }

      requirePrivilege({ resource: 'host', action: 'migrate-receive', objects: {}, knownFields: [] })

      if (vm === undefined) {
        throw new JobError(t('job:vm-migrate:missing-vm'))
      }

      if (isVmOperationPending(vm, MIGRATION_OPERATIONS)) {
        throw new JobRunningError(t('job:vm-migrate:in-progress'))
      }

      requirePrivilege({ resource: 'vm', action: 'migrate-send', objects: vm, knownFields: vmFields })

      if (areMigrationHostsRestricted(vm)) {
        throw new JobRestrictedError(t('permission-required'))
      }

      if (vm.power_state === VM_POWER_STATE.PAUSED) {
        throw new JobError(t('job:vm-migrate:paused'))
      }

      if (isVmMigrationBlocked(vm)) {
        throw new JobError(t('job:vm-migrate:blocked-operation'))
      }

      if (payload !== undefined && getHostById(payload.hostId) === undefined) {
        throw new JobError(t('job:vm-migrate:missing-host'))
      }
    },
  }
})
