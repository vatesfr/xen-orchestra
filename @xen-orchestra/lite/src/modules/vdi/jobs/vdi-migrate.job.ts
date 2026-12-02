import { srsArg } from '@/jobs/args.ts'
import { VBD_TYPE } from '@/libs/xen-api/xen-api.enums.ts'
import type { XenApiError, XenApiSr, XenApiVdi } from '@/libs/xen-api/xen-api.types.ts'
import { vdisArg } from '@/modules/vdi/jobs/vdi-args.ts'
import { vmArg } from '@/modules/vm/jobs/vm-args.ts'
import { areVmToolsDetected } from '@/modules/vm/utils/vm.util.ts'
import { useVbdStore } from '@/stores/xen-api/vbd.store.ts'
import { useVmGuestMetricsStore } from '@/stores/xen-api/vm-guest-metrics.store.ts'
import { useVmStore } from '@/stores/xen-api/vm.store.ts'
import { useXenApiStore } from '@/stores/xen-api.store.ts'
import { defineJob, JobError, JobRunningError } from '@core/packages/job'
import { useI18n } from 'vue-i18n'

export const useVdiMigrateJob = defineJob('vdi.migrate', [vdisArg, srsArg, vmArg], () => {
  const { t } = useI18n()
  const xapi = useXenApiStore().getXapi()
  const { getByOpaqueRefs: getVbds } = useVbdStore().subscribe()
  const { getByOpaqueRef: getGuestMetrics } = useVmGuestMetricsStore().subscribe()
  const { getByOpaqueRef: getVm } = useVmStore().subscribe()

  // VDI.pool_migrate needs a running VM: otherwise, copy the VDI, move its VBDs to the copy and delete it, as XO 6 does
  async function migrateByCopy(vdi: XenApiVdi, srRef: XenApiSr['$ref']) {
    const [copyRef] = await xapi.vdi.copy(vdi.$ref, srRef)

    await Promise.all(
      getVbds(vdi.VBDs).map(async vbd => {
        await xapi.vbd.delete(vbd.$ref)
        await xapi.vbd.create({
          vmRefs: vbd.VM,
          vdiRef: copyRef,
          userdevice: vbd.userdevice,
          bootable: vbd.bootable,
          mode: vbd.mode,
          type: vbd.type,
          other_config: vbd.other_config,
          qos_algorithm_params: vbd.qos_algorithm_params,
          qos_algorithm_type: vbd.qos_algorithm_type,
        })
      })
    )

    await xapi.vdi.delete(vdi.$ref)
  }

  // XAPI refuses to live migrate a VDI while a disk of its VM has CBT enabled: disable it, as XO 6 does.
  // The next delta backup enables it again, and is a full one after a migration anyway.
  // Returns false when there is no implicit workaround: the VDI is attached to several VMs
  async function disableCbt(vdi: XenApiVdi): Promise<boolean> {
    // the VM store leaves out the control domain, whose VBDs are a XAPI internal (e.g. during an export)
    const vms = getVbds(vdi.VBDs)
      .map(vbd => getVm(vbd.VM))
      .filter(vm => vm !== undefined)

    if (vms.length > 1) {
      return false
    }

    const vdiRefs =
      vms.length === 0
        ? vdi.$ref
        : getVbds(vms[0].VBDs)
            .filter(vbd => vbd.type === VBD_TYPE.DISK && !vbd.empty)
            .map(vbd => vbd.VDI)

    await xapi.vdi.disableCbt(vdiRefs)

    return true
  }

  async function liveMigrate(vdi: XenApiVdi, srRef: XenApiSr['$ref']) {
    try {
      await xapi.vdi.poolMigrate(vdi.$ref, srRef)
    } catch (error) {
      if ((error as XenApiError).message !== 'VDI_CBT_ENABLED' || !(await disableCbt(vdi))) {
        throw error
      }

      await xapi.vdi.poolMigrate(vdi.$ref, srRef)
    }
  }

  const isVdiPlugged = (vdi: XenApiVdi) => getVbds(vdi.VBDs).some(vbd => vbd.currently_attached)

  return {
    run: async (vdis, srs) => {
      const srRef = srs[0].$ref

      await Promise.all(vdis.map(vdi => (isVdiPlugged(vdi) ? liveMigrate(vdi, srRef) : migrateByCopy(vdi, srRef))))
    },

    validate: (isRunning, vdis, _srs, vm) => {
      if (vdis.length === 0) {
        throw new JobError(t('job:vdi-migrate:missing-vdi'))
      }

      if (isRunning) {
        throw new JobRunningError(t('job:migrate:in-progress'))
      }

      if (vdis.some(isVdiPlugged) && (vm === undefined || !areVmToolsDetected(getGuestMetrics(vm.guest_metrics)))) {
        throw new JobError(t('vm-tools-missing'))
      }
    },
  }
})
