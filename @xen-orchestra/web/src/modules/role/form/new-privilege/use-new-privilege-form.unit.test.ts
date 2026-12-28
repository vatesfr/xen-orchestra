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

  it.each([
    ['manual-selection', 'id:|(pool-1 pool-2)'],
    ['dynamic-selection', 'tags:production'],
    ['all-objects', undefined],
  ] as const)('preserves both quarantine directions when reopening %s privileges', async (scopeType, selector) => {
    const privilege = { resource: 'firewall', action: 'quarantine:add', effect: 'allow', selector } as const
    const form = mountComposable(() => useNewPrivilegeForm(privilege)).wrapper.vm
    form.formData.details.actions.push('quarantine:remove')
    const payloads = await form.validateAndBuildPayloads()
    expect(payloads).toEqual([privilege, { ...privilege, action: 'quarantine:remove' }])

    for (const payload of payloads!) {
      const reopened = mountComposable(() => useNewPrivilegeForm(payload)).wrapper.vm
      expect(reopened.formData.scope.scopeType).toBe(scopeType)
      expect(await reopened.validateAndBuildPayloads()).toEqual([payload])
    }
  })
})
