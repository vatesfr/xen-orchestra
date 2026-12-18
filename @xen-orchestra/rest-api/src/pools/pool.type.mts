import type {
  BOND_MODE,
  PoolRollingUpdateRecoveryUnrestoredItem,
  Xapi,
  XcpPatches,
  XoAlarm,
  XoHost,
  XoPif,
  XoSr,
  XoVm,
  XoVmTemplate,
  XsPatches,
} from '@vates/types'
import { Unbrand } from '../open-api/common/response.common.mjs'

// the names are the ones PATCH /networks/{id} takes (name_label, name_description, MTU); name, description and mtu
// are the names these routes took before and still work. tsoa cannot express "exactly one of", so name and
// name_label are both optional here and normalizeNetworkCreateBody (network.service.mts) refuses a body with neither
type BaseCreateNetworkBody = {
  /**
   * @deprecated use `name_label`
   */
  name?: string
  name_label?: string
  /**
   * @deprecated use `name_description`
   */
  description?: string
  name_description?: string
  /**
   * @deprecated use `MTU`
   * @isInt
   * @minimum 68 the MTU must be at least 68 (RFC 791)
   */
  mtu?: number
  // no @default here: tsoa would fill it in before the controller runs, so a body giving only the deprecated mtu would
  // also carry MTU and be refused. normalizeNetworkCreateBody applies the 1500 instead
  /**
   * MTU of the network, 1500 when neither MTU nor mtu is given
   * @isInt
   * @minimum 68 the MTU must be at least 68 (RFC 791)
   */
  MTU?: number
  nbd?: boolean
  /**
   * NBD in clear, only on a network dedicated to backups. Mutually exclusive with `nbd`
   */
  insecureNbd?: boolean
}

export type CreateNetworkBody = BaseCreateNetworkBody & {
  /**
   * @deprecated use `pifId`
   */
  pif?: XoPif['id']
  pifId?: XoPif['id']

  /**
   * @minimum 0 vlan must be between 0 and 4094
   * @maximum 4094 vlan must be between 0 and 4094
   */
  vlan: number
}

export type CreateBondedNetworkBody = BaseCreateNetworkBody & {
  pifIds: XoPif['id'][]
  bondMode: BOND_MODE
}

export type CreateInternalNetworkBody = BaseCreateNetworkBody

export type CreateVmParams = Parameters<Xapi['createVm']>[1]
/**
 * Properties that is applied after the VM creation
 */
export type CreateVmAfterCreateParams = {
  cloud_config?: string
  network_config?: string
  boot?: boolean
  destroy_cloud_config_vdi?: boolean
  createVtpm?: boolean
}
export type CreateVmBody = Omit<
  CreateVmParams,
  'nameLabel' | 'existingVdis' | 'vdis' | 'affinityHost' | 'installRepository' | 'highAvailability'
> & {
  high_availability: CreateVmParams['highAvailability']
  /** template UUID */
  template: XoVmTemplate['uuid']
  affinity?: XoHost['id']
  // Need to rewrite theses type because Unbrand cannot work with Union types
  vdis?: (
    | {
        name_label: string
        size: number
        sr?: string
        name_description?: string
      }
    | {
        userdevice: string
        name_label?: string
        size?: number
        sr?: string
        name_description?: string
      }
    | {
        destroy: true
        userdevice: string
      }
  )[]
  install?:
    | {
        method: 'cdrom'
        /** VDI ID */
        repository: string
      }
    | {
        method: 'network'
        repository: ''
      }
} & CreateVmAfterCreateParams

export type PoolDashboard = {
  hosts: {
    status: {
      running: number
      disabled: number
      halted: number
      total: number
    }
    topFiveUsage: {
      ram: { name_label: string; size: number; usage: number; percent: number; id: Unbrand<XoHost>['id'] }[]
      cpu: { name_label: string; percent: number; id: Unbrand<XoHost>['id'] }[]
    }
    missingPatches:
      | {
          hasAuthorization: false
        }
      | { hasAuthorization: true; missingPatches: XcpPatches[] | XsPatches[] }
  }
  vms: {
    status: {
      running: number
      halted: number
      paused: number
      total: number
      suspended: number
    }
    topFiveUsage?: {
      cpu: { id: Unbrand<XoVm>['id']; name_label: string; percent: number }[]
      ram: { id: Unbrand<XoVm>['id']; name_label: string; percent: number; memory: number; memoryFree: number }[]
      isExpired?: boolean
    }
  }
  srs: {
    topFiveUsage: {
      name_label: string
      id: Unbrand<XoSr>['id']
      percent: number
      physical_usage: number
      size: number
    }[]
  }
  alarms: Unbrand<XoAlarm>['id'][]
  cpuProvisioning: {
    total: number
    assigned: number
    percent: number
  }
}

export type RollingPoolActionBody = {
  /** Skip the backup safety check before rebooting the hosts. Defaults to false. */
  bypassBackupCheck?: boolean
  shutdownPinnedVms?: boolean
}

export type FinalizeRollingUpdateBody = {
  /**
   * Close the record without restoring what the update left unrestored, or when its record cannot be read: the items
   * are abandoned and listed in the task, nothing is restored nor changed in the pool. Defaults to false.
   */
  force?: boolean
}

/** The item to restore, as listed in `unrestoredItems` by the recovery of the rolling pool update. */
export type RestoreRollingUpdateItemBody = Pick<PoolRollingUpdateRecoveryUnrestoredItem, 'type' | 'id'>

export type ResumeRollingUpdateBody = {
  /**
   * Keep what an operator changed since the update: the update starts from the current state, as a new one would.
   * Without it, such changes block the update. Defaults to false.
   */
  acceptOperatorChanges?: boolean
  /** Skip the backup safety check before rebooting the hosts, asked again on each resume. Defaults to false. */
  bypassBackupCheck?: boolean
}

export type RollingPoolUpdateBody = RollingPoolActionBody & {
  /**
   * Start the update even though the master is already up to date while another host is not, ie from a pool left
   * partially updated. Without it, such a pool is refused with an `incorrect state` error listing the outdated hosts.
   * Ignored on older XenServer and Citrix Hypervisor pools, which are never refused. Defaults to false.
   */
  acceptCurrentStateAsBaseline?: boolean
}
