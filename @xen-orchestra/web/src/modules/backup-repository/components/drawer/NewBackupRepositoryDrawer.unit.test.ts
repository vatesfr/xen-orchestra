import NewBackupRepositoryDrawer from '@/modules/backup-repository/components/drawer/NewBackupRepositoryDrawer.vue'
import BackupRepositoryDetailsStep from '@/modules/backup-repository/components/form/steps/BackupRepositoryDetailsStep.vue'
import BackupRepositoryGeneralStep from '@/modules/backup-repository/components/form/steps/BackupRepositoryGeneralStep.vue'
import NewBackupRepositoryReviewStep from '@/modules/backup-repository/components/form/steps/NewBackupRepositoryReviewStep.vue'
import { VALID_BACKUP_REPOSITORY_DETAILS } from '@/test/backup-repository-details.ts'
import { t } from '@/test/i18n.ts'
import { mockXoProxyCollection } from '@/test/mock-xo-proxy-collection.ts'
import { mountSettled } from '@/test/mount-with-props.ts'
import {
  itConfirmsOnceSubmitted,
  itFollowsPreviousStep,
  itIsFirstStep,
  itStaysOnStepWhenInvalid,
} from '@core-test/drawer.ts'
import { chooseFieldOption, fillField } from '@core-test/find-input-labels.ts'
import { findShownComponentNames } from '@core-test/find-shown-components.ts'
import { getButton } from '@core-test/get-button.ts'
import { submitForm } from '@core-test/submit-form.ts'
import type { VueWrapper } from '@vue/test-utils'

mockXoProxyCollection()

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
  await chooseFieldOption(wrapper, t('type'), t('nfs'))
  await chooseFieldOption(wrapper, t('backup-format'), t('vhd-file'), { detailed: true })
  await submitForm(wrapper)

  return wrapper
}

async function mountDrawerAtReviewStep() {
  const wrapper = await mountDrawerAtDetailsStep()
  await fillField(wrapper, t('host-or-ip-address'), VALID_BACKUP_REPOSITORY_DETAILS.nfs.host)
  await fillField(wrapper, t('path-on-share'), VALID_BACKUP_REPOSITORY_DETAILS.nfs.path)
  await submitForm(wrapper)

  return wrapper
}

describe('general step', () => {
  itIsFirstStep(mountDrawer, findRenderedSteps, ['general'])
})

describe('details step', () => {
  itFollowsPreviousStep(mountDrawerAtDetailsStep, findRenderedSteps, {
    step: ['details'],
    previousStep: ['general'],
    nextButton: t('action:continue'),
  })

  itStaysOnStepWhenInvalid(
    'stays on the details step when it is submitted while invalid',
    mountDrawerAtDetailsStep,
    findRenderedSteps,
    ['details']
  )
})

describe('review step', () => {
  itFollowsPreviousStep(mountDrawerAtReviewStep, findRenderedSteps, {
    step: ['review'],
    previousStep: ['details'],
    nextButton: t('action:create'),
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
