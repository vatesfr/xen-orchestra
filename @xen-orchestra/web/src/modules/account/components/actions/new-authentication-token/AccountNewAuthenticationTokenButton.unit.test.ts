import AccountNewAuthenticationTokenButton from '@/modules/account/components/actions/new-authentication-token/AccountNewAuthenticationTokenButton.vue'
import { useNewAuthenticationToken } from '@/modules/account/composables/use-new-authentication-token.composable.ts'
import { createJobStub } from '@/test/create-job-result.ts'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { t } from '@/test/i18n.ts'
import UiButton from '@core/components/ui/button/UiButton.vue'
import { mount } from '@vue/test-utils'

// The composable runs the creation job, which calls the REST API
const newToken = createJobStub(useNewAuthenticationToken, result => ({
  openNewAuthenticationTokenDrawer: result.run,
  isCreatingAuthenticationToken: result.isRunning,
}))

beforeEach(() => {
  newToken.reset()
})

function mountButton() {
  return mount(AccountNewAuthenticationTokenButton, { global: createGlobalTestConfig() }).getComponent(UiButton)
}

it('offers to create an authentication token', () => {
  const button = mountButton()

  expect(button.text()).toBe(t('new'))
  expect(button.props('leftIcon')).toBe('fa:plus')
})

it('opens the creation drawer when clicking the button', async () => {
  await mountButton().trigger('click')

  expect(newToken.run).toHaveBeenCalledOnce()
})

it('is busy while a token is being created', () => {
  newToken.setState({ canRun: false, isRunning: true })

  expect(mountButton().props('busy')).toBe(true)
})
