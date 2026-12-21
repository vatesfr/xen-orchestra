import { hostFields, useXoHostCollection } from '@/modules/host/remote-resources/use-xo-host-collection.ts'
import { poolFields, useXoPoolCollection } from '@/modules/pool/remote-resources/use-xo-pool-collection.ts'
import { useXoVdiCollection, vdiFields } from '@/modules/vdi/remote-resources/use-xo-vdi-collection.ts'
import {
  useXoVmTemplateCollection,
  vmTemplateFields,
} from '@/modules/vm/remote-resources/use-xo-vm-template-collection.ts'
import { useJobPrivilegeRequirement } from '@/shared/composables/job-privilege-requirement.composable.ts'
import { useXoTaskUtils } from '@/shared/composables/xo-task-utils.composable.ts'
import { fetchPost } from '@/shared/utils/fetch.util.ts'
import { defineJob, defineJobArg, JobError, JobRunningError } from '@core/packages/job'
import type { XoGpuGroup, XoHost, XoPool, XoSr, XoTask, XoVdi, XoVgpuType, XoVm, XoVmTemplate } from '@vates/types'
import { compact } from 'lodash-es'
import type { Ref } from 'vue'
import { useI18n } from 'vue-i18n'

export type NewVmVdiPayload =
  | /** Create VDI */ {
      name_label: string
      size: number
      sr: XoSr['id'] | undefined
      name_description?: string
    }
  | /** Update VDI */ {
      userdevice: string
      name_label?: string
      size?: number
      sr?: XoSr['id']
      name_description?: string
    }
  | /** Destroy VDI */ {
      destroy: true
      userdevice: string
    }

// Payload that the REST API expects
type TCreateVmPayload = {
  autoPoweron?: boolean
  memory?: number
  name_description?: string
  name_label: string
  clone?: boolean
  poolId: XoPool['id']
  template: XoVmTemplate['uuid']
  affinity?: XoHost['id']
  high_availability?: '' | 'restart' | 'best-effort'
  vdis?: NewVmVdiPayload[]
  vifs?: unknown[]
  install?: {
    method: 'cdrom' | 'network' | 'ssh-key'
    repository: XoVdi['id'] | ''
  }
  cloud_config?: string
  network_config?: string
  boot?: boolean
  destroy_cloud_config_vdi?: boolean
  vgpuType?: XoVgpuType['id']
  gpuGroup?: XoGpuGroup['id']
  copyHostBiosString?: boolean
  hvmBootFirmware?: 'uefi' | 'bios'
  createVtpm?: boolean
}
const payloadsArg = defineJobArg<Ref<TCreateVmPayload>>({
  identify: payload => payload.value.poolId,
  toArray: true,
})

export const useXoVmCreateJob = defineJob('vm.create', [payloadsArg], () => {
  const { monitorTask } = useXoTaskUtils()
  const { t } = useI18n()
  const { getPoolsByIds } = useXoPoolCollection()
  const { vmsTemplatesByPool } = useXoVmTemplateCollection()
  const { getVdisByIds } = useXoVdiCollection()
  const { getHostsByIds } = useXoHostCollection()
  const { requirePrivilege } = useJobPrivilegeRequirement()

  function getTemplate({ poolId, template: templateUuid }: TCreateVmPayload) {
    return vmsTemplatesByPool.value.get(poolId)?.find(template => template.uuid === templateUuid)
  }

  return {
    run(payloads): Promise<PromiseSettledResult<XoVm['id']>[]> {
      return Promise.allSettled(
        payloads.map(async payload => {
          const { poolId, ...rest } = payload.value
          const { taskId } = await fetchPost<{ taskId: XoTask['id'] }>(`pools/${poolId}/actions/create_vm`, rest)
          const { id } = await monitorTask<{ id: XoVm['id'] }>(taskId)
          return id
        })
      )
    },

    validate(isRunning, payloads) {
      if (isRunning) {
        throw new JobRunningError(t('job:create:in-progress'))
      }

      if (payloads.length === 0) {
        throw new JobError(t('job:arg:missing-payload'))
      }

      const vmPayloads = payloads.map(payload => payload.value)

      const pools = getPoolsByIds(vmPayloads.map(vmPayload => vmPayload.poolId))

      requirePrivilege({ resource: 'pool', action: 'create:vm', objects: pools, knownFields: poolFields })

      const templates = compact(vmPayloads.map(vmPayload => getTemplate(vmPayload)))

      requirePrivilege({
        resource: 'vm-template',
        action: 'instantiate',
        objects: templates,
        knownFields: vmTemplateFields,
      })

      const isos = getVdisByIds(compact(vmPayloads.map(vmPayload => vmPayload.install?.repository)))

      requirePrivilege({ resource: 'vdi', action: 'boot', objects: isos, knownFields: vdiFields })

      const affinityHosts = getHostsByIds(compact(vmPayloads.map(vmPayload => vmPayload.affinity)))

      requirePrivilege({ resource: 'host', action: 'allow-vm', objects: affinityHosts, knownFields: hostFields })

      payloads.forEach(payload => {
        const { value } = payload

        if (value.poolId === undefined) {
          throw new JobError(t('job:arg:pool-id-required'))
        }

        if (value.template === undefined) {
          throw new JobError(t('job:arg:template-uuid-required'))
        }

        if (
          value.install !== undefined &&
          (value.install.method === undefined || value.install.repository === undefined)
        ) {
          throw new JobError(t('job:vm-create:incomplete-install-mode'))
        }

        if (value.name_label.length === 0) {
          throw new JobError(t('job:arg:name-required'))
        }

        if (value.vdis?.some(vdi => !('userdevice' in vdi) && vdi.sr === undefined)) {
          throw new JobError(t('job:arg:sr-vdi-required'))
        }
      })
    },
  }
})
