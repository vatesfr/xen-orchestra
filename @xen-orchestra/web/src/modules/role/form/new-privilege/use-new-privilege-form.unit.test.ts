import { useNewPrivilegeForm } from '@/modules/role/form/new-privilege/use-new-privilege-form.ts'
import { mountComposable } from '@/test/mount-composable.ts'

describe('firewall privileges', () => {
  it('edits the selected pools while keeping the firewall resource and action', async () => {
    const privilege = { resource: 'firewall', action: 'publish', effect: 'allow', selector: 'id:pool-1' } as const
    const form = mountComposable(() => useNewPrivilegeForm(privilege)).wrapper.vm

    expect(form.selectableResource).toBe('pool')
    expect(form.selectorSchema).toHaveProperty('name_label')
    expect(form.formData.scope.selectedIds).toEqual(['pool-1'])

    form.formData.scope.selectedIds.push('pool-2')

    expect(await form.validateAndBuildPayloads()).toEqual([{ ...privilege, selector: 'id:|(pool-1 pool-2)' }])
  })
})
