import type { FrontXoHost } from '@/modules/host/remote-resources/use-xo-host-collection.ts'
import type { FrontXoSr } from '@/modules/storage-repository/remote-resources/use-xo-sr-collection.ts'
import {
  isIsoSr,
  isIsoSrOfPool,
  isSrReachableFromHost,
  isWritableSrOfPool,
} from '@/modules/storage-repository/utils/xo-sr.util.ts'
import type { FrontXoVm } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'

// What the VDI is for: a VM, which it is then attached to, or an SR, where it stays unattached.
// An SR reached from a host carries that host, which then limits the SRs the VDI can go to
export type VdiTarget = { vm: FrontXoVm } | { sr: FrontXoSr; hostId?: FrontXoHost['id'] }

export function getTargetVm(target: VdiTarget): FrontXoVm | undefined {
  return 'vm' in target ? target.vm : undefined
}

export function getTargetSr(target: VdiTarget): FrontXoSr | undefined {
  return 'sr' in target ? target.sr : undefined
}

export function getTargetPoolId(target: VdiTarget) {
  return 'vm' in target ? target.vm.$pool : target.sr.$pool
}

export function getTargetHostId(target: VdiTarget): FrontXoHost['id'] | undefined {
  return 'sr' in target ? target.hostId : undefined
}

export function isIsoSrTarget(target: VdiTarget): boolean {
  const sr = getTargetSr(target)

  return sr !== undefined && isIsoSr(sr)
}

// Whether the VDI of this target can go to this SR
export function isSrOfferedForTarget(sr: FrontXoSr, target: VdiTarget): boolean {
  // An ISO SR target can only be swapped for another ISO SR
  const isOfferedSrOfPool = isIsoSrTarget(target) ? isIsoSrOfPool : isWritableSrOfPool
  const hostId = getTargetHostId(target)

  return isOfferedSrOfPool(sr, getTargetPoolId(target)) && (hostId === undefined || isSrReachableFromHost(sr, hostId))
}
