import NewBackupRepositoryDrawer from '@/modules/backup-repository/components/drawer/NewBackupRepositoryDrawer.vue'
import BackupRepositoryDetailsStep from '@/modules/backup-repository/components/form/steps/BackupRepositoryDetailsStep.vue'
import BackupRepositoryGeneralStep from '@/modules/backup-repository/components/form/steps/BackupRepositoryGeneralStep.vue'
import NewBackupRepositoryReviewStep from '@/modules/backup-repository/components/form/steps/NewBackupRepositoryReviewStep.vue'
import { t } from '@/test/i18n.ts'
import { proxyCollectionMock, mockXoProxyCollection } from '@/test/mock-xo-proxy-collection.ts'
import { mountSettled } from '@/test/mount-with-props.ts'
import { itCancelsFromCancelButton, itConfirmsOnceSubmitted, itGoesBackToStep, itShowsStep } from '@core-test/drawer.ts'
import { fillField, getInputWrapper } from '@core-test/find-input-labels.ts'
import { findShownComponentNames } from '@core-test/find-shown-components.ts'
import { getButton } from '@core-test/get-button.ts'
import { chooseSelectOption } from '@core-test/select.ts'
import { submitForm } from '@core-test/submit-form.ts'
import type { VueWrapper } from '@vue/test-utils'

mockXoProxyCollection()

beforeEach(() => {
  proxyCollectionMock.reset()
})

const STEPS = {
  general: BackupRepositoryGeneralStep,
  details: BackupRepositoryDetailsStep,
  review: NewBackupRepositoryReviewStep,
}

function mountDrawer() {
  return mountSettled(NewBackupRepositoryDrawer, {}, { attachTo: document.body })
}

function findRenderedSteps(wrapper: VueWrapper) {
  return findShownComponentNames(wrapper, STEPS)
}

async function mountDrawerAtDetailsStep() {
  const wrapper = await mountDrawer()
  await fillField(wrapper, t('name'), 'My repository')
  await chooseSelectOption(wrapper, t('nfs'), { container: getInputWrapper(wrapper, t('type')) })
  await chooseSelectOption(wrapper, t('vhd-file'), {
    container: getInputWrapper(wrapper, t('backup-format')),
    detailed: true,
  })
  await submitForm(wrapper)

  return wrapper
}

async function mountDrawerAtReviewStep() {
  const wrapper = await mountDrawerAtDetailsStep()
  await fillField(wrapper, t('host-or-ip-address'), '192.168.1.10')
  await fillField(wrapper, t('path-on-share'), '/exports/backups')
  await submitForm(wrapper)

  return wrapper
}

it.each([
  ['general', mountDrawer],
  ['details', mountDrawerAtDetailsStep],
] as const)('stays on the %s step when it is submitted while invalid', async (step, mountDrawerAtStep) => {
  const wrapper = await mountDrawerAtStep()

  await submitForm(wrapper)

  expect(findRenderedSteps(wrapper)).toEqual([step])
})

describe('general step', () => {
  itShowsStep('is the first step, offering to cancel or to continue', mountDrawer, findRenderedSteps, {
    step: ['general'],
    buttons: [t('cancel'), t('action:continue')],
  })

  itCancelsFromCancelButton(mountDrawer)
})

describe('details step', () => {
  itShowsStep(
    'follows a valid general step, offering to go back or to continue',
    mountDrawerAtDetailsStep,
    findRenderedSteps,
    { step: ['details'], buttons: [t('action:back'), t('action:continue')] }
  )

  itGoesBackToStep('goes back to the general step, without cancelling', mountDrawerAtDetailsStep, findRenderedSteps, [
    'general',
  ])
})

describe('review step', () => {
  itShowsStep('follows valid details, offering to go back or to create', mountDrawerAtReviewStep, findRenderedSteps, {
    step: ['review'],
    buttons: [t('action:back'), t('action:create')],
  })

  itConfirmsOnceSubmitted('confirms with the repository to create when it is submitted', mountDrawerAtReviewStep, {
    name: 'My repository',
    url: expect.any(String),
  })

  it('goes back to the step a section asks to edit', async () => {
    const wrapper = await mountDrawerAtReviewStep()

    await getButton(wrapper, t('action:edit')).trigger('click')

    expect(findRenderedSteps(wrapper)).toEqual(['general'])
  })
})
