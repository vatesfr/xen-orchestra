import V2vPrerequisiteStatus from '@/modules/v2v/components/source/V2vPrerequisiteStatus.vue'
import V2vSourceConnectionForm from '@/modules/v2v/components/source/V2vSourceConnectionForm.vue'
import { useV2vConnectionForm } from '@/modules/v2v/form/use-v2v-connection-form.ts'
import FormTextInput from '@/shared/components/form/FormTextInput.vue'
import { findCardTitleLabel } from '@/test/find-card-title.ts'
import { findSelectStubLabels } from '@/test/find-select-stub-labels.ts'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { t } from '@/test/i18n.ts'
import { mountComposable } from '@/test/mount-composable.ts'
import { mountWithSetupResult } from '@/test/mount-with-setup.ts'
import UiAlert from '@core/components/ui/alert/UiAlert.vue'
import UiInput from '@core/components/ui/input/UiInput.vue'
import { findInfoLabels } from '@core-test/find-accented-labels.ts'
import { findInputLabels } from '@core-test/find-input-labels.ts'
import { getButton, getUiButton } from '@core-test/get-button.ts'
import { chooseSelectOption } from '@core-test/select.ts'
import { V2V_PLATFORM } from '@vates/types'
import { flushPromises, mount } from '@vue/test-utils'
import { h, reactive } from 'vue'

type FormProps = InstanceType<typeof V2vSourceConnectionForm>['$props']

function createForm() {
  return mountComposable(() => ({ form: reactive(useV2vConnectionForm()) })).wrapper.vm.form
}

// The select of the platform is defined by the form, here mounted apart: it is stubbed, its options are covered by
// the test of the form
function mountConnectionForm(props: Partial<FormProps> = {}, { attachTo }: { attachTo?: HTMLElement } = {}) {
  return mount(V2vSourceConnectionForm, {
    attachTo,
    props: {
      form: createForm(),
      prerequisite: { state: 'ok' },
      canConnect: true,
      isConnecting: false,
      connectionError: undefined,
      ...props,
    },
    global: createGlobalTestConfig({ stubs: { FormSelect: true } }),
  })
}

function createHypervForm() {
  const form = createForm()
  form.platform = V2V_PLATFORM.HYPERV

  return form
}

function getConnectButton(wrapper: ReturnType<typeof mountConnectionForm>) {
  return getUiButton(wrapper, t('action:connect'))
}

it('shows the prerequisite check', () => {
  const wrapper = mountConnectionForm({ prerequisite: { state: 'checking' } })

  expect(wrapper.getComponent(V2vPrerequisiteStatus).props('prerequisite')).toEqual({ state: 'checking' })
})

it.each([
  [V2V_PLATFORM.VMWARE, 'v2v:connect-new-vmware-source'],
  [V2V_PLATFORM.HYPERV, 'v2v:connect-new-hyperv-source'],
])('connects a new %s source, checking the prerequisite of that platform', (platform, titleKey) => {
  const form = createForm()
  form.platform = platform
  const wrapper = mountConnectionForm({ form })

  expect(findCardTitleLabel(wrapper)).toBe(t(titleKey))
  expect(wrapper.getComponent(V2vPrerequisiteStatus).props('platform')).toBe(platform)
})

it('asks for the platform of the source first', () => {
  expect(findSelectStubLabels(mountConnectionForm())).toEqual([t('type')])
})

// As the source step does, the form is defined above the component: its real select then finds its options
it('moves to a Hyper-V source once picked as the type of the source', async () => {
  const { wrapper, result: form } = mountWithSetupResult(() => {
    const form = reactive(useV2vConnectionForm())

    return {
      result: form,
      render: () =>
        h(V2vSourceConnectionForm, {
          form,
          prerequisite: { state: 'ok' },
          canConnect: true,
          isConnecting: false,
          connectionError: undefined,
        }),
    }
  })

  await chooseSelectOption(wrapper, t('hyperv'))

  expect(form.platform).toBe(V2V_PLATFORM.HYPERV)
  expect(findCardTitleLabel(wrapper)).toBe(t('v2v:connect-new-hyperv-source'))
  expect(form.formData.port).toBe('5985')
  expect(wrapper.find('.option').exists()).toBe(false)
})

it('asks for the host, port, username and password, all required', () => {
  const wrapper = mountConnectionForm()

  expect(findInputLabels(wrapper)).toEqual([t('host'), t('port'), t('username'), t('password')])
  expect(wrapper.findAllComponents(UiInput).map(input => input.props('required'))).toEqual([true, true, true, true])
})

it('explains what skipping the SSL check means', () => {
  expect(mountConnectionForm().get('.option').text()).toBe(`${t('skip-ssl-check')}${t('skip-ssl-check-info')}`)
})

it('tells how a Hyper-V host is reached instead of the SSL check it does not have', () => {
  const wrapper = mountConnectionForm({ form: createHypervForm() })

  expect(wrapper.find('.option').exists()).toBe(false)
  expect(findInfoLabels(wrapper)).toContain(t('v2v:hyperv:connection-info'))
})

it('does not tell how a Hyper-V host is reached for VMware', () => {
  expect(findInfoLabels(mountConnectionForm())).not.toContain(t('v2v:hyperv:connection-info'))
})

it('focuses the password on request', () => {
  const wrapper = mountConnectionForm({}, { attachTo: document.body })

  wrapper.vm.focusPassword()

  expect(document.activeElement).toBe(wrapper.get('input[type="password"]').element)
})

it('shows the error of a field under it', async () => {
  const form = createForm()
  const wrapper = mountConnectionForm({ form })

  await form.validate()
  await flushPromises()

  expect(findInfoLabels(wrapper.findAllComponents(FormTextInput)[0])).toEqual([t('host-required')])
})

it('warns about storing credentials only when remembering the connection', async () => {
  const form = createForm()
  const wrapper = mountConnectionForm({ form })

  expect(wrapper.text()).not.toContain(t('remember-credentials-warning'))

  form.formData.remember = true
  await flushPromises()

  expect(wrapper.text()).toContain(t('remember-credentials-warning'))
})

it('shows the connection error only when there is one', () => {
  expect(mountConnectionForm().findComponent(UiAlert).exists()).toBe(false)
  expect(mountConnectionForm({ connectionError: 'host unreachable' }).getComponent(UiAlert).text()).toContain(
    'host unreachable'
  )
})

it('submits the form', async () => {
  const wrapper = mountConnectionForm()

  await wrapper.get('form').trigger('submit')

  expect(wrapper.emitted('submit')).toHaveLength(1)
})

it('cancels', async () => {
  const wrapper = mountConnectionForm()

  await getButton(wrapper, t('cancel')).trigger('click')

  expect(wrapper.emitted('cancel')).toHaveLength(1)
})

it('cannot connect while the prerequisites are not met', () => {
  expect(getConnectButton(mountConnectionForm({ canConnect: false })).props('disabled')).toBe(true)
  expect(getConnectButton(mountConnectionForm()).props('disabled')).toBe(false)
})

it('shows the connection in progress', () => {
  expect(getConnectButton(mountConnectionForm({ isConnecting: true })).props('busy')).toBe(true)
})
