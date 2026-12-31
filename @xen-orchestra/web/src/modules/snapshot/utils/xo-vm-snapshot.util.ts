import type { FrontXoVmSnapshot } from '@/modules/snapshot/components/remote-resources/use-xo-vm-snapshot-collection.ts'

export function getLatestVmSnapshot(snapshots: FrontXoVmSnapshot[]): FrontXoVmSnapshot | undefined {
  if (snapshots.length === 0) {
    return undefined
  }

  return snapshots.reduce((latest, current) => {
    return current.snapshot_time > latest.snapshot_time ? current : latest
  })
}
