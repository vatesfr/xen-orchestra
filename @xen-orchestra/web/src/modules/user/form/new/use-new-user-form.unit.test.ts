import type { FrontXoGroup, useXoGroupCollection } from '@/modules/group/remote-resources/use-xo-group-collection.ts'
import type { FrontXoRole } from '@/modules/role/remote-resources/use-xo-role-collection.ts'
import { useNewUserForm } from '@/modules/user/form/new/use-new-user-form.ts'
import { createMockCollection } from '@/test/find-by-id.ts'
import { mountComposableWithI18n } from '@/test/mount-composable.ts'
import { mockModule } from '@/test/spy-on-module.ts'
import { ref } from 'vue'

const roleIds = ['role-1', 'role-2'] as FrontXoRole['id'][]

const groups = ref<FrontXoGroup[]>([])

mockModule(import('@/modules/group/remote-resources/use-xo-group-collection.ts'), () => ({
  useXoGroupCollection: (() =>
    createMockCollection('Group', 'Groups', groups)) as unknown as typeof useXoGroupCollection,
}))

function mountFilledNewUserForm() {
  const form = mountComposableWithI18n(() => useNewUserForm())

  Object.assign(form.formData.details, {
    username: 'ada.lovelace',
    firstname: 'Ada',
    lastname: 'Lovelace',
    email: 'ada@example.com',
    password: 'secret',
    passwordConfirmation: 'secret',
  })

  form.formData.roles.roleIds = roleIds

  return form
}

describe('directRoleIds', () => {
  it('holds the selected roles of a plain user', () => {
    const form = mountFilledNewUserForm()

    expect(form.directRoleIds).toEqual(roleIds)
  })

  it('is empty for an administrator', () => {
    const form = mountFilledNewUserForm()
    form.formData.roles.permission = 'admin'

    expect(form.directRoleIds).toEqual([])
  })

  it('holds the selected roles again once the administrator is back to a plain user', () => {
    const form = mountFilledNewUserForm()
    form.formData.roles.permission = 'admin'
    form.formData.roles.permission = 'none'

    expect(form.directRoleIds).toEqual(roleIds)
  })
})

describe('validateAndBuildPayload', () => {
  it('builds a plain user with its roles', async () => {
    const form = mountFilledNewUserForm()

    const payload = await form.validateAndBuildPayload()

    expect(payload?.user.permission).toBe('none')
    expect(payload?.roleIds).toEqual(roleIds)
  })

  it('builds an administrator without any role', async () => {
    const form = mountFilledNewUserForm()
    form.formData.roles.permission = 'admin'

    const payload = await form.validateAndBuildPayload()

    expect(payload?.user.permission).toBe('admin')
    expect(payload?.roleIds).toEqual([])
  })
})
