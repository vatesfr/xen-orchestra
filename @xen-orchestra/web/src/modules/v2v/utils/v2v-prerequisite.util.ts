import { V2V_PLATFORM, type XoV2vStatus } from '@vates/types'

export type V2vPrerequisiteState =
  | { state: 'checking' }
  | { state: 'ok' }
  | { state: 'error'; error: string | undefined }

// What the XO machine needs to import from each platform: vectura reads the VMware disks, the Hyper-V ones are read
// from an SMB share XO mounts
const PREREQUISITES: Record<V2V_PLATFORM, keyof XoV2vStatus> = {
  [V2V_PLATFORM.VMWARE]: 'vectura',
  [V2V_PLATFORM.HYPERV]: 'smb',
}

// A status already received stays authoritative over a later failed refresh
export function getV2vPrerequisiteState({
  status,
  hasError,
  platform,
}: {
  status: XoV2vStatus | undefined
  hasError: boolean
  platform: V2V_PLATFORM
}): V2vPrerequisiteState {
  if (status === undefined) {
    return hasError ? { state: 'error', error: undefined } : { state: 'checking' }
  }

  const prerequisite = status[PREREQUISITES[platform]]

  if (prerequisite.status === 'error') {
    return { state: 'error', error: prerequisite.error }
  }

  return { state: 'ok' }
}

export function isV2vPrerequisiteOk(prerequisite: V2vPrerequisiteState): boolean {
  return prerequisite.state === 'ok'
}
