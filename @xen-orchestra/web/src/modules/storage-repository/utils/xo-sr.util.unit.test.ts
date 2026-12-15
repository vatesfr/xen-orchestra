import type { FrontXoSr } from '@/modules/storage-repository/remote-resources/use-xo-sr-collection.ts'
import {
  isIsoSr,
  isIsoSrOfPool,
  isSrReachableFromHost,
  isWritableSrOfPool,
} from '@/modules/storage-repository/utils/xo-sr.util.ts'
import { OTHER_POOL_ID } from '@/test/create-pool.ts'
import { createSr } from '@/test/create-sr.ts'

describe('isWritableSrOfPool', () => {
  const sr = createSr()

  it('accepts a writable SR of the pool', () => {
    expect(isWritableSrOfPool(sr, sr.$pool)).toBe(true)
  })

  it.each([
    ['an ISO SR', createSr({ content_type: 'iso' }), sr.$pool],
    ['an SR without size', createSr({ size: 0 }), sr.$pool],
    ['an SR of another pool', sr, OTHER_POOL_ID],
    ['any SR while the pool is unknown', sr, undefined],
  ])('rejects %s', (_, candidate, poolId) => {
    expect(isWritableSrOfPool(candidate, poolId)).toBe(false)
  })
})

describe('isIsoSr', () => {
  const isoSr = createSr({ SR_type: 'iso', content_type: 'iso' })

  it('accepts an ISO library', () => {
    expect(isIsoSr(isoSr)).toBe(true)
  })

  it.each([
    ['the tools SR', createSr({ ...isoSr, is_tools_sr: true })],
    ['an ISO library holding something else than ISOs', createSr({ ...isoSr, content_type: 'user' })],
    ['an SR of another type holding ISOs', createSr({ ...isoSr, SR_type: 'udev' })],
    ['a regular SR', createSr()],
  ])('rejects %s', (_, candidate) => {
    expect(isIsoSr(candidate)).toBe(false)
  })
})

describe('isIsoSrOfPool', () => {
  const isoSr = createSr({ SR_type: 'iso', content_type: 'iso' })

  it('accepts an ISO SR of the pool', () => {
    expect(isIsoSrOfPool(isoSr, isoSr.$pool)).toBe(true)
  })

  it.each([
    ['a regular SR', createSr(), isoSr.$pool],
    ['an ISO SR of another pool', isoSr, OTHER_POOL_ID],
    ['any SR while the pool is unknown', isoSr, undefined],
  ])('rejects %s', (_, candidate, poolId) => {
    expect(isIsoSrOfPool(candidate, poolId)).toBe(false)
  })
})

describe('isSrReachableFromHost', () => {
  const localSr = createSr()
  const otherHostId = 'host-other' as FrontXoSr['$container']

  it.each([
    ['a local SR from its own host', localSr, localSr.$container],
    ['a shared SR from any host', createSr({ shared: true, $container: localSr.$pool }), otherHostId],
  ])('accepts %s', (_, candidate, hostId) => {
    expect(isSrReachableFromHost(candidate, hostId)).toBe(true)
  })

  it('rejects a local SR from another host', () => {
    expect(isSrReachableFromHost(localSr, otherHostId)).toBe(false)
  })
})
