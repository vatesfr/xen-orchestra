import type { FrontXoHost } from '@/modules/host/remote-resources/use-xo-host-collection.ts'
import {
  getTargetHostId,
  getTargetPoolId,
  getTargetSr,
  getTargetVm,
  isIsoSrTarget,
} from '@/modules/vdi/utils/vdi-target.util.ts'
import { VDI_FORM_ISO_SR_TARGET, VDI_FORM_SR, VDI_FORM_SR_TARGET, VDI_FORM_VM } from '@/test/vdi-form-fixtures.ts'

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
