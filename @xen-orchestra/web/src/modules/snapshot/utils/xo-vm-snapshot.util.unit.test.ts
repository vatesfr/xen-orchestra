import type { FrontXoVmSnapshot } from '@/modules/snapshot/components/remote-resources/use-xo-vm-snapshot-collection.ts'
import { getLatestVmSnapshot } from '@/modules/snapshot/utils/xo-vm-snapshot.util.ts'
import { createVmSnapshot } from '@/test/create-vm-snapshot.ts'

describe('getLatestVmSnapshot', () => {
  it('returns undefined when there is no snapshot', () => {
    expect(getLatestVmSnapshot([])).toBeUndefined()
  })

  it('returns the snapshot with the most recent snapshot time, whatever its position', () => {
    const oldest = createVmSnapshot({ id: 'snapshot-1' as FrontXoVmSnapshot['id'], snapshot_time: 1600000000 })
    const latest = createVmSnapshot({ id: 'snapshot-2' as FrontXoVmSnapshot['id'], snapshot_time: 1700000000 })
    const middle = createVmSnapshot({ id: 'snapshot-3' as FrontXoVmSnapshot['id'], snapshot_time: 1650000000 })

    expect(getLatestVmSnapshot([oldest, latest, middle])).toBe(latest)
  })
})
