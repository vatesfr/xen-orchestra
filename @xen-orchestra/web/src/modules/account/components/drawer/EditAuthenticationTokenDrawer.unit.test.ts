import EditAuthenticationTokenDrawer from '@/modules/account/components/drawer/EditAuthenticationTokenDrawer.vue'
import { createAuthenticationToken } from '@/test/create-authentication-token.ts'
import { cancelDrawer, findDrawerButtonLabels, submitDrawer } from '@/test/drawer.ts'
import { findInputLabels } from '@/test/find-input-labels.ts'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { t } from '@/test/i18n.ts'
import { mount } from '@vue/test-utils'

function mountDrawer() {
  return mount(EditAuthenticationTokenDrawer, {
    props: { token: createAuthenticationToken({ description: 'CI' }) },
    global: createGlobalTestConfig(),
  })
}

it('titles the drawer with the edition of a token', () => {
  expect(mountDrawer().get('.ui-drawer .header').text()).toBe(t('action:edit-authentication-token'))
})

it('offers the description only, filled from the token', () => {
  const wrapper = mountDrawer()

  expect(findInputLabels(wrapper)).toEqual([t('description')])
  expect(wrapper.get('input').element.value).toBe('CI')
})

it('offers to cancel or to save', () => {
  expect(findDrawerButtonLabels(mountDrawer())).toEqual([t('cancel'), t('action:save')])
})

it('confirms with the edited description', async () => {
  const wrapper = mountDrawer()
  await wrapper.get('input').setValue('Deployment')

  await submitDrawer(wrapper)

  expect(wrapper.emitted('confirm')).toEqual([[{ description: 'Deployment' }]])
})

it('cancels from the cancel button', async () => {
  const wrapper = mountDrawer()

  await cancelDrawer(wrapper)

  expect(wrapper.emitted('cancel')).toHaveLength(1)
  expect(wrapper.emitted('confirm')).toBeUndefined()
})
