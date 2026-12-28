import AccountNewSshKeyButton from '@/modules/account/components/actions/new-ssh-key/AccountNewSshKeyButton.vue'
import { useNewSshKey } from '@/modules/account/composables/use-new-ssh-key.composable.ts'
import { createJobStub } from '@/test/create-job-result.ts'
import { createUser } from '@/test/create-user.ts'
import { t } from '@/test/i18n.ts'
import { itRunsJobFromButton } from '@/test/job-button.ts'
import UiButton from '@core/components/ui/button/UiButton.vue'

// The composable runs the creation job, which calls the REST API
const newSshKey = createJobStub(useNewSshKey, result => ({
  openNewSshKeyDrawer: result.run,
  isCreatingSshKey: result.isRunning,
  isNewSshKeyRestricted: result.isRestricted,
}))

const mountButton = itRunsJobFromButton(AccountNewSshKeyButton, {
  targetProp: 'user',
  createTarget: createUser,
  getButton: wrapper => wrapper.getComponent(UiButton),
  job: newSshKey,
  // The composable receives the user as a getter
  toJobTarget: user => user,
  disabledWhenCannotRun: false,
})

it('offers to create an SSH key', () => {
  const button = mountButton().getComponent(UiButton)

  expect(button.text()).toBe(t('new'))
  expect(button.props('leftIcon')).toBe('fa:plus')
})

it('is restricted when the creation of an SSH key is restricted', () => {
  newSshKey.setState({ canRun: false, isRestricted: true })

  expect(mountButton().getComponent(UiButton).props('restricted')).toBe(true)
})
