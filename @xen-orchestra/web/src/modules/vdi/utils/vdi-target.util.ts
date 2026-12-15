import type { FrontXoSr } from '@/modules/storage-repository/remote-resources/use-xo-sr-collection.ts'
import { isIsoSr } from '@/modules/storage-repository/utils/xo-sr.util.ts'
import type { FrontXoVm } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'

// What the VDI is for: a VM, which it is then attached to, or an SR, where it stays unattached
export type VdiTarget = { vm: FrontXoVm } | { sr: FrontXoSr }

export function getTargetVm(target: VdiTarget): FrontXoVm | undefined {
  return 'vm' in target ? target.vm : undefined
}

export function getTargetSr(target: VdiTarget): FrontXoSr | undefined {
  return 'sr' in target ? target.sr : undefined
}

export function getTargetPoolId(target: VdiTarget) {
  return 'vm' in target ? target.vm.$pool : target.sr.$pool
}

export function isIsoSrTarget(target: VdiTarget): boolean {
  const sr = getTargetSr(target)

  return sr !== undefined && isIsoSr(sr)
}
