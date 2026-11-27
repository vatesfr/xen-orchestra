import { useInstallUpdateForm } from '@/modules/appliance/form/install-update/use-install-update-form.ts'
import { mountComposable } from '@/test/mount-composable.ts'

function mountInstallUpdateForm() {
  return mountComposable(() => useInstallUpdateForm()).wrapper.vm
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
