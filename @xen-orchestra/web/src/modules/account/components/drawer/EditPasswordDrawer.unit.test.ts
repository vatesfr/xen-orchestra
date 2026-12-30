import EditPasswordDrawer from '@/modules/account/components/drawer/EditPasswordDrawer.vue'
import { cancelDrawer, findDrawerButtonLabels, submitDrawer } from '@/test/drawer.ts'
import { findInputLabels, getInputMessage } from '@/test/find-input-labels.ts'
import { findTitles } from '@/test/find-titles.ts'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { t } from '@/test/i18n.ts'
import VtsRequiredHint from '@core/components/required-hint/VtsRequiredHint.vue'
import { toDangerMessage } from '@core/utils/input-wrapper-message.util.ts'
import { mount, type VueWrapper } from '@vue/test-utils'

function mountDrawer(errorMessage?: string) {
  return mount(EditPasswordDrawer, {
    props: { errorMessage },
    global: createGlobalTestConfig(),
  })
}

function getField(wrapper: VueWrapper, label: string) {
  const field = wrapper.findAll('.vts-input-wrapper').find(field => field.get('.ui-label').text().includes(label))

  if (field === undefined) {
    throw new Error(`No field labelled "${label}"`)
  }

  return field
}

async function fill(wrapper: VueWrapper, label: string, value: string) {
  await getField(wrapper, label).get('input').setValue(value)
}

async function fillPasswords(wrapper: VueWrapper, oldPassword: string, newPassword: string, confirmation: string) {
  await fill(wrapper, t('old-password'), oldPassword)
  await fill(wrapper, t('new-password'), newPassword)
  await fill(wrapper, t('confirm-new-password'), confirmation)
}

it('titles the drawer with the edition of the password', () => {
  expect(mountDrawer().get('.ui-drawer .header').text()).toBe(t('action:edit-password'))
})

it('offers the old password, the new one and its confirmation as password inputs', () => {
  const wrapper = mountDrawer()

  expect(findInputLabels(wrapper)).toEqual([t('old-password'), t('new-password'), t('confirm-new-password')])
  expect(wrapper.findAll('input').map(input => input.attributes('type'))).toEqual(['password', 'password', 'password'])
})

it('titles the fields with the general information', () => {
  expect(findTitles(mountDrawer())).toEqual([t('general-information')])
})

it('advises to choose a strong password', () => {
  expect(mountDrawer().text()).toContain(t('password-strength-info'))
})

it('explains the required fields', () => {
  expect(mountDrawer().findComponent(VtsRequiredHint).exists()).toBe(true)
})

it('offers to cancel or to save', () => {
  expect(findDrawerButtonLabels(mountDrawer())).toEqual([t('cancel'), t('action:save')])
})

it('cancels from the cancel button', async () => {
  const wrapper = mountDrawer()

  await cancelDrawer(wrapper)

  expect(wrapper.emitted('cancel')).toHaveLength(1)
  expect(wrapper.emitted('confirm')).toBeUndefined()
})

it('confirms with the old and the new password when it is submitted', async () => {
  const wrapper = mountDrawer()
  await fillPasswords(wrapper, 'old-secret', 'new-secret', 'new-secret')

  await submitDrawer(wrapper)

  expect(wrapper.emitted('confirm')).toEqual([[{ oldPassword: 'old-secret', newPassword: 'new-secret' }]])
})

it('does not confirm when it is submitted empty', async () => {
  const wrapper = mountDrawer()

  await submitDrawer(wrapper)

  expect(wrapper.emitted('confirm')).toBeUndefined()
})

it('does not confirm when the confirmation differs from the new password', async () => {
  const wrapper = mountDrawer()
  await fillPasswords(wrapper, 'old-secret', 'new-secret', 'other-secret')

  await submitDrawer(wrapper)

  expect(wrapper.emitted('confirm')).toBeUndefined()
  expect(getInputMessage(wrapper, t('confirm-new-password'))).toEqual(
    toDangerMessage(t('form:error:password-mismatch'))
  )
})

it('shows no error by default', () => {
  expect(getInputMessage(mountDrawer(), t('old-password'))).toBeUndefined()
})

it('shows why the password could not be changed under the old password', () => {
  const wrapper = mountDrawer('Wrong password')

  expect(getInputMessage(wrapper, t('old-password'))).toEqual(toDangerMessage('Wrong password'))
})

it('clears the error once the old password is edited', async () => {
  const wrapper = mountDrawer('Wrong password')

  await fill(wrapper, t('old-password'), 'another-secret')

  expect(getInputMessage(wrapper, t('old-password'))).toBeUndefined()
})
