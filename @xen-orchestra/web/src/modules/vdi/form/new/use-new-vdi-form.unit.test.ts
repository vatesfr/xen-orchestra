import { useNewVdiForm } from '@/modules/vdi/form/new/use-new-vdi-form.ts'
import { mountComposableWithI18n } from '@/test/mount-composable.ts'
import { EMPTY_VDI_PAYLOAD, VDI_FORM_PV_VM, VDI_FORM_VM, VDI_SHARED_PAYLOAD } from '@/test/vdi-form-fixtures.ts'
import { toDangerMessage } from '@core/utils/input-wrapper-message.util.ts'

// `vm: undefined` mounts the form of a VDI attached to no VM
function mountNewVdiForm(options: { vm?: typeof VDI_FORM_VM; allocatedSpace?: number } = {}) {
  const { allocatedSpace } = options
  const vm = 'vm' in options ? options.vm : VDI_FORM_VM
  const form = mountComposableWithI18n(() => useNewVdiForm(vm))
  form.allocatedSpaceBindings['onUpdate:modelValue'](allocatedSpace)

  return form
}

describe('allocatedSpaceBindings', () => {
  it('asks for the allocated space', () => {
    const form = mountNewVdiForm()

    expect(form.allocatedSpaceBindings).toMatchObject({ label: form.t('allocated-space'), required: true })
  })
})

describe('validate', () => {
  it.each([
    ['a missing allocated space', undefined, 'allocated-space-required', {}],
    ['an allocated space that is not a number', NaN, 'form:error:numeric', {}],
    ['an allocated space under 1 GiB', 0, 'form:error:minimum', { min: 1 }],
  ])('rejects %s and reports it on the field', async (_, allocatedSpace, key, params) => {
    const form = mountNewVdiForm({ allocatedSpace })

    expect(await form.validate()).toBe(false)
    expect(form.allocatedSpaceBindings.error).toEqual(toDangerMessage(form.t(key, params)))
  })

  it('accepts an allocated space', async () => {
    const form = mountNewVdiForm({ allocatedSpace: 10 })

    expect(await form.validate()).toBe(true)
    expect(form.allocatedSpaceBindings.error).toBeUndefined()
  })
})

describe('bootableDisabledReason', () => {
  it.each([
    [undefined, 'a PV VM', VDI_FORM_PV_VM],
    ['pv-vms-only', 'an HVM VM', VDI_FORM_VM],
    ['only-available-when-attached-to-vm', 'no VM', undefined],
  ])('is %s for %s', (key, _, vm) => {
    const form = mountNewVdiForm({ vm })

    expect(form.bootableDisabledReason).toBe(key === undefined ? undefined : form.t(key))
  })
})

describe('buildPayload', () => {
  it('describes an empty read-write VDI of the allocated space', () => {
    expect(mountNewVdiForm({ allocatedSpace: 10 }).buildPayload(VDI_SHARED_PAYLOAD)).toEqual(EMPTY_VDI_PAYLOAD)
  })

  it('makes the VDI read-only when asked', () => {
    const form = mountNewVdiForm({ allocatedSpace: 10 })
    form.readOnly = true

    expect(form.buildPayload(VDI_SHARED_PAYLOAD)).toMatchObject({ read_only: true })
  })

  it.each([true, false])('tells whether a PV VM boots on the VDI: %s', bootable => {
    const form = mountNewVdiForm({ vm: VDI_FORM_PV_VM, allocatedSpace: 10 })
    form.bootable = bootable

    expect(form.buildPayload(VDI_SHARED_PAYLOAD)).toMatchObject({ bootable })
  })

  it('leaves the boot of an HVM VM aside', () => {
    const form = mountNewVdiForm({ allocatedSpace: 10 })
    form.bootable = true

    expect(form.buildPayload(VDI_SHARED_PAYLOAD)).not.toHaveProperty('bootable')
  })

  it('leaves the boot aside without a VM', () => {
    const form = mountNewVdiForm({ vm: undefined, allocatedSpace: 10 })
    form.bootable = true

    expect(form.buildPayload(VDI_SHARED_PAYLOAD)).not.toHaveProperty('bootable')
  })
})
