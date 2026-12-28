import OtpDisableModal from '@/modules/account/components/modal/OtpDisableModal.vue'
import { submitDrawer } from '@/test/drawer.ts'
import { findInputLabels, getInputMessage } from '@/test/find-input-labels.ts'
import { requiredMessage } from '@/test/form-messages.ts'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { t } from '@/test/i18n.ts'
import VtsOverlayCancelButton from '@core/components/overlay/VtsOverlayCancelButton.vue'
import { toDangerMessage } from '@core/utils/input-wrapper-message.util.ts'
import { mount } from '@vue/test-utils'

function mountModal(wrongCode = false) {
  return mount(OtpDisableModal, {
    props: { wrongCode },
    global: createGlobalTestConfig(),
  })
}

it('asks to confirm the deactivation of the OTP authentication', () => {
  const wrapper = mountModal()

  expect(wrapper.get('.ui-modal .main .typo-h4').text()).toBe(t('modal:otp-disable-title'))
})

it('offers to go back or to disable', () => {
  const buttons = mountModal()
    .findAll('.ui-modal .buttons button')
    .map(button => button.text())

  expect(buttons).toEqual([t('action:go-back'), t('action:disable')])
})

it('cancels from the go back button', async () => {
  const wrapper = mountModal()

  await wrapper.getComponent(VtsOverlayCancelButton).trigger('click')

  expect(wrapper.emitted('cancel')).toHaveLength(1)
  expect(wrapper.emitted('confirm')).toBeUndefined()
})

it('asks for the verification code', () => {
  expect(findInputLabels(mountModal())).toEqual([t('verification-code')])
})

it('confirms with the code when it is submitted', async () => {
  const wrapper = mountModal()
  await wrapper.get('input').setValue('123456')

  await submitDrawer(wrapper)

  expect(wrapper.emitted('confirm')).toEqual([[{ otp: '123456' }]])
  expect(wrapper.emitted('cancel')).toBeUndefined()
})

it('does not confirm when no code is entered', async () => {
  const wrapper = mountModal()

  await submitDrawer(wrapper)

  expect(wrapper.emitted('confirm')).toBeUndefined()
  expect(getInputMessage(wrapper, t('verification-code'))).toEqual([requiredMessage()])
})

it('shows no error by default', () => {
  expect(getInputMessage(mountModal(), t('verification-code'))).toEqual([])
})

it('tells when the server refused the code', () => {
  expect(getInputMessage(mountModal(true), t('verification-code'))).toEqual([toDangerMessage(t('invalid-code'))])
})

it('clears the error once the code is edited', async () => {
  const wrapper = mountModal(true)

  await wrapper.get('input').setValue('123456')

  expect(getInputMessage(wrapper, t('verification-code'))).toEqual([])
})
