import {
  getVdiFormTargetPoolId,
  getVdiFormTargetSr,
  getVdiFormTargetVm,
} from '@/modules/vdi/utils/vdi-form-target.util.ts'
import { VDI_FORM_SR, VDI_FORM_VM } from '@/test/vdi-form-fixtures.ts'

describe('getVdiFormTargetVm', () => {
  it('returns the VM of a VM target', () => {
    expect(getVdiFormTargetVm({ vm: VDI_FORM_VM })).toBe(VDI_FORM_VM)
  })

  it('returns undefined for an SR target', () => {
    expect(getVdiFormTargetVm({ sr: VDI_FORM_SR })).toBeUndefined()
  })
})

describe('getVdiFormTargetSr', () => {
  it('returns the SR of an SR target', () => {
    expect(getVdiFormTargetSr({ sr: VDI_FORM_SR })).toBe(VDI_FORM_SR)
  })

  it('returns undefined for a VM target', () => {
    expect(getVdiFormTargetSr({ vm: VDI_FORM_VM })).toBeUndefined()
  })
})

describe('getVdiFormTargetPoolId', () => {
  it.each([
    ['a VM target', { vm: VDI_FORM_VM }, VDI_FORM_VM.$pool],
    ['an SR target', { sr: VDI_FORM_SR }, VDI_FORM_SR.$pool],
  ])('returns the pool of %s', (_, target, poolId) => {
    expect(getVdiFormTargetPoolId(target)).toBe(poolId)
  })
})
