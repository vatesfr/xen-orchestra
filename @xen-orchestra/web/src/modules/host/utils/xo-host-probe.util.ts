import type { FrontXoHost } from '@/modules/host/remote-resources/use-xo-host-collection.ts'
import { fetchPost } from '@/shared/utils/fetch.util.ts'

export type HostProbe = 'nfs' | 'zfs' | 'hba' | 'hba_exists' | 'iscsi_iqns' | 'iscsi_luns' | 'iscsi_exists'

export function probeHost<TResult>(hostId: FrontXoHost['id'], probe: HostProbe, body?: object): Promise<TResult> {
  return fetchPost<TResult>(`hosts/${hostId}/actions/probe_${probe}?sync=true`, body)
}
