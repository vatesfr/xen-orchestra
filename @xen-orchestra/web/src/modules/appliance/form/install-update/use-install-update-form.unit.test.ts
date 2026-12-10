import { useInstallUpdateForm } from '@/modules/appliance/form/install-update/use-install-update-form.ts'
import { mountComposable } from '@/test/mount-composable.ts'

function mountInstallUpdateForm(snapshotErrorMessage?: string) {
  return mountComposable(() => useInstallUpdateForm(snapshotErrorMessage)).wrapper.vm
}

describe('buildPayload', () => {
  it('takes no snapshot by default', () => {
    const form = mountInstallUpdateForm()

    expect(form.snapshotCheckboxBindings.modelValue).toBe(false)
    expect(form.buildPayload()).toEqual({ snapshot: false })
  })

  it('takes a snapshot once checked', () => {
    const form = mountInstallUpdateForm()
    form.snapshotCheckboxBindings['onUpdate:modelValue'](true)

    expect(form.buildPayload()).toEqual({ snapshot: true })
  })
})

describe('snapshotCheckboxBindings', () => {
  it('is enabled without a disabled reason when the snapshot can be taken', () => {
    expect(mountInstallUpdateForm().snapshotCheckboxBindings).toMatchObject({
      disabled: false,
      disabledReason: undefined,
    })
  })

  it('is disabled, with the reason, when the snapshot cannot be taken', () => {
    expect(mountInstallUpdateForm('The XOA VM is unknown').snapshotCheckboxBindings).toMatchObject({
      disabled: true,
      disabledReason: 'The XOA VM is unknown',
    })
  })
})
