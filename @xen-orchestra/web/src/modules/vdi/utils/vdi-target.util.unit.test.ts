import type { FrontXoHost } from '@/modules/host/remote-resources/use-xo-host-collection.ts'
import type { FrontXoSr } from '@/modules/storage-repository/remote-resources/use-xo-sr-collection.ts'
import {
  getTargetHostId,
  getTargetPoolId,
  getTargetSources,
  getTargetSr,
  getTargetVm,
  isIsoSrTarget,
  isSrOfferedForTarget,
} from '@/modules/vdi/utils/vdi-target.util.ts'
import { VDI_SOURCE } from '@/shared/constants.ts'
import { createSr } from '@/test/create-sr.ts'
import {
  VDI_FORM_ISO_SR,
  VDI_FORM_ISO_SR_TARGET,
  VDI_FORM_OTHER_ISO_SR,
  VDI_FORM_OTHER_SR,
  VDI_FORM_SR,
  VDI_FORM_SR_TARGET,
  VDI_FORM_VM,
} from '@/test/vdi-form-fixtures.ts'

describe('getTargetVm', () => {
  it('returns the VM of a VM target', () => {
    expect(getTargetVm({ vm: VDI_FORM_VM })).toBe(VDI_FORM_VM)
  })

  it('returns undefined for an SR target', () => {
    expect(getTargetVm({ sr: VDI_FORM_SR })).toBeUndefined()
  })
})

describe('getTargetSr', () => {
  it('returns the SR of an SR target', () => {
    expect(getTargetSr({ sr: VDI_FORM_SR })).toBe(VDI_FORM_SR)
  })

  it('returns undefined for a VM target', () => {
    expect(getTargetSr({ vm: VDI_FORM_VM })).toBeUndefined()
  })
})

describe('getTargetPoolId', () => {
  it.each([
    ['a VM target', { vm: VDI_FORM_VM }, VDI_FORM_VM.$pool],
    ['an SR target', { sr: VDI_FORM_SR }, VDI_FORM_SR.$pool],
  ])('returns the pool of %s', (_, target, poolId) => {
    expect(getTargetPoolId(target)).toBe(poolId)
  })
})

describe('getTargetHostId', () => {
  const hostId = 'host-456' as FrontXoHost['id']

  it('returns the host an SR target was reached from', () => {
    expect(getTargetHostId({ sr: VDI_FORM_SR, hostId })).toBe(hostId)
  })

  it.each([
    ['an SR target reached from its pool', VDI_FORM_SR_TARGET],
    ['a VM target', { vm: VDI_FORM_VM }],
  ])('returns undefined for %s', (_, target) => {
    expect(getTargetHostId(target)).toBeUndefined()
  })
})

describe('isIsoSrTarget', () => {
  it('is true for an ISO SR target', () => {
    expect(isIsoSrTarget(VDI_FORM_ISO_SR_TARGET)).toBe(true)
  })

  it.each([
    ['a regular SR target', VDI_FORM_SR_TARGET],
    ['a VM target', { vm: VDI_FORM_VM }],
  ])('is false for %s', (_, target) => {
    expect(isIsoSrTarget(target)).toBe(false)
  })
})

describe('getTargetSources', () => {
  it.each([
    ['Empty and File for a VM target', { vm: VDI_FORM_VM }, [VDI_SOURCE.EMPTY, VDI_SOURCE.FILE]],
    ['Empty and File for a regular SR target', VDI_FORM_SR_TARGET, [VDI_SOURCE.EMPTY, VDI_SOURCE.FILE]],
    ['URL only for an ISO SR target', VDI_FORM_ISO_SR_TARGET, [VDI_SOURCE.URL]],
  ])('gives %s', (_, target, sources) => {
    expect(getTargetSources(target)).toEqual(sources)
  })
})

describe('isSrOfferedForTarget', () => {
  const otherPoolSr = createSr({ $pool: 'pool-other' as FrontXoSr['$pool'] })

  it.each([
    ['a writable SR of the pool for a VM target', VDI_FORM_SR, { vm: VDI_FORM_VM }],
    ['a writable SR of the pool for a regular SR target', VDI_FORM_OTHER_SR, VDI_FORM_SR_TARGET],
    ['an ISO SR of the pool for an ISO SR target', VDI_FORM_OTHER_ISO_SR, VDI_FORM_ISO_SR_TARGET],
  ])('offers %s', (_, sr, target) => {
    expect(isSrOfferedForTarget(sr, target)).toBe(true)
  })

  it.each([
    ['an ISO SR for a VM target', VDI_FORM_ISO_SR, { vm: VDI_FORM_VM }],
    ['an ISO SR for a regular SR target', VDI_FORM_ISO_SR, VDI_FORM_SR_TARGET],
    ['a writable SR for an ISO SR target', VDI_FORM_SR, VDI_FORM_ISO_SR_TARGET],
    ['an SR of another pool', otherPoolSr, VDI_FORM_SR_TARGET],
  ])('does not offer %s', (_, sr, target) => {
    expect(isSrOfferedForTarget(sr, target)).toBe(false)
  })

  describe('for an SR target reached from a host', () => {
    const hostId = VDI_FORM_SR.$container as FrontXoHost['id']
    const otherHostId = 'host-other' as FrontXoSr['$container']

    it.each([
      ['a local SR of that host', VDI_FORM_OTHER_SR, true],
      ['a shared SR of another host', createSr({ ...VDI_FORM_OTHER_SR, $container: otherHostId, shared: true }), true],
      ['a local SR of another host', createSr({ ...VDI_FORM_OTHER_SR, $container: otherHostId }), false],
    ])('tells whether %s is offered', (_, sr, isOffered) => {
      expect(isSrOfferedForTarget(sr, { sr: VDI_FORM_SR, hostId })).toBe(isOffered)
    })
  })
})
