import { useSupportBundleForm } from '@/modules/appliance/form/support-bundle/use-support-bundle-form.ts'
import { SUPPORT_BUNDLE_GROUPS } from '@/modules/appliance/types/support-bundle.type.ts'
import { mockXoCollections, xoCollectionsMock } from '@/test/mock-xo-collections.ts'
import { mountComposableWithI18n } from '@/test/mount-composable.ts'
import { toDangerMessage } from '@core/utils/input-wrapper-message.util.ts'
import { flushPromises } from '@vue/test-utils'

mockXoCollections('pool')

beforeEach(() => {
  xoCollectionsMock.reset()
})

function mountForm({ passphrase = 'secret', confirmation }: { passphrase?: string; confirmation?: string } = {}) {
  const form = mountComposableWithI18n(() => useSupportBundleForm())
  form.passphraseInputBindings['onUpdate:modelValue'](passphrase)
  form.passphraseConfirmationInputBindings['onUpdate:modelValue'](confirmation ?? passphrase)

  return form
}

it('exports everything by default', async () => {
  expect(await mountForm().validateAndBuildPayload()).toEqual({
    passphrase: 'secret',
    anonymize: false,
    groups: [...SUPPORT_BUNDLE_GROUPS],
  })
})

it('exports the selected groups, anonymized', async () => {
  const form = mountForm()
  form.groupsBindings['onUpdate:modelValue'](['users'])
  form.anonymizeCheckboxBindings['onUpdate:modelValue'](true)

  expect(await form.validateAndBuildPayload()).toEqual({ passphrase: 'secret', anonymize: true, groups: ['users'] })
  expect(form.hasTasks).toBe(false)
})

it('requires a passphrase', async () => {
  const form = mountForm({ passphrase: '' })

  expect(await form.validateAndBuildPayload()).toBeUndefined()
  await flushPromises()
  expect(form.passphraseInputBindings.error).toEqual(
    toDangerMessage(form.t('appliance:support-bundle-passphrase-required'))
  )
})

it('requires the same passphrase twice', async () => {
  const form = mountForm({ confirmation: 'secert' })

  expect(await form.validateAndBuildPayload()).toBeUndefined()
  await flushPromises()
  expect(form.passphraseConfirmationInputBindings.error).toEqual(
    toDangerMessage(form.t('appliance:support-bundle-passphrase-mismatch'))
  )
})

it('requires at least one group', async () => {
  const form = mountForm()
  form.groupsBindings['onUpdate:modelValue']([])

  expect(await form.validateAndBuildPayload()).toBeUndefined()
  await flushPromises()
  expect(form.groupsBindings.error).toEqual(toDangerMessage(form.t('appliance:support-bundle-content-required')))
})
