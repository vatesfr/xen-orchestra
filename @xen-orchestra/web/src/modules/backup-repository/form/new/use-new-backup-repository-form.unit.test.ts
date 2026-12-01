import {
  fillBackupRepositoryDetails,
  fillNewBackupRepositoryForm,
  mountNewBackupRepositoryForm,
  selectBackupRepositoryType,
  VALID_BACKUP_REPOSITORY_DETAILS,
} from '@/test/backup-repository-details.ts'
import { createProxy, PROXY_ID } from '@/test/create-proxy.ts'
import { itIsInvalid, itIsValid } from '@/test/form-cases.ts'
import { t } from '@/test/i18n.ts'
import { proxyCollectionMock, mockXoProxyCollection } from '@/test/mock-xo-proxy-collection.ts'
import { dangerMessage } from '@core-test/field-messages.ts'
import { flushPromises } from '@vue/test-utils'
import { type BackupRepositoryType, format as formatBackupRepositoryUrl } from 'xo-remote-parser'

const ENCRYPTION_KEY = '0123456789abcdef0123456789ABCDEF'

mockXoProxyCollection()

beforeEach(() => {
  proxyCollectionMock.proxies.value = [createProxy()]
})

type NewForm = ReturnType<typeof mountNewBackupRepositoryForm>

// A type that does not lock the storage mode leaves it unset, which the general step requires
async function fillForm(form: NewForm, filled?: Parameters<typeof fillNewBackupRepositoryForm>[1]) {
  await fillNewBackupRepositoryForm(form, filled)

  form.general.formData.backupFormat ??= 'vhd'
  await flushPromises()
}

const NFS_DETAILS = { nfs: VALID_BACKUP_REPOSITORY_DETAILS.nfs }

function fillNfsDetails(form: NewForm) {
  fillBackupRepositoryDetails(form, NFS_DETAILS)
}

async function mountFormAtStep(step: 'details' | 'review') {
  const form = mountNewBackupRepositoryForm()
  await fillForm(form, { details: NFS_DETAILS })
  form.goToStep(step)

  return form
}

describe('steps', () => {
  it('leaves the details step unlabelled until a type is selected', () => {
    const form = mountNewBackupRepositoryForm()

    expect(form.steps.map(step => step.label)).toEqual([form.t('br-details'), '', form.t('review-and-confirm')])
  })

  it('labels the details step after the selected type', async () => {
    const form = mountNewBackupRepositoryForm()

    await selectBackupRepositoryType(form.general, 'nfs')

    expect(form.steps.map(step => step.label)).toEqual([
      form.t('br-details'),
      form.t('br-type-details', { type: form.t('nfs') }),
      form.t('review-and-confirm'),
    ])
  })
})

describe('details', () => {
  it('starts the details of a newly selected type from scratch', async () => {
    const form = mountNewBackupRepositoryForm()
    await selectBackupRepositoryType(form.general, 'nfs')
    fillNfsDetails(form)

    await selectBackupRepositoryType(form.general, 'smb')
    await selectBackupRepositoryType(form.general, 'nfs')

    expect(form.details.nfs.formData).toMatchObject({ host: '', path: '' })
  })

  it('starts the details from scratch when switching between azure and azurite', async () => {
    const form = mountNewBackupRepositoryForm()
    await selectBackupRepositoryType(form.general, 'azure')
    form.details.azure.formData.hostName = VALID_BACKUP_REPOSITORY_DETAILS.azure.hostName

    await selectBackupRepositoryType(form.general, 'azurite')

    expect(form.details.azure.formData.hostName).toBe('')
  })
})

describe('general', () => {
  // The general step of a new encrypted repository, with that key
  async function mountEncryptedGeneralStep(encryptionKey: string) {
    const form = mountNewBackupRepositoryForm()
    await fillForm(form, { type: 's3', general: { encrypted: true, encryptionKey } })

    return form.general
  }

  itIsInvalid(
    ['0123456789abcdef', `${ENCRYPTION_KEY}0`, 'g123456789abcdef0123456789abcdef'].map(encryptionKey => ({
      name: `rejects the malformed encryption key ${encryptionKey}`,
      mountForm: () => mountEncryptedGeneralStep(encryptionKey),
      errors: { encryptionKey: dangerMessage(t('encryption-key-invalid', { n: 32 })) },
    }))
  )

  itIsValid([
    {
      name: 'accepts a 32 hexadecimal characters encryption key, whatever its case',
      mountForm: () => mountEncryptedGeneralStep(ENCRYPTION_KEY),
    },
  ])
})

describe('next', () => {
  it('starts on the general step', () => {
    expect(mountNewBackupRepositoryForm().currentStep).toBe('general')
  })

  it('stays on the general step while it is invalid', async () => {
    const form = mountNewBackupRepositoryForm()

    expect(await form.next()).toBe(false)
    expect(form.currentStep).toBe('general')
  })

  it('moves to the details step once the general step is valid', async () => {
    const form = mountNewBackupRepositoryForm()
    await fillForm(form)

    expect(await form.next()).toBe(true)
    expect(form.currentStep).toBe('details')
  })

  it('stays on the details step while the details of the selected type are invalid', async () => {
    const form = mountNewBackupRepositoryForm()
    await fillForm(form)
    form.goToStep('details')

    expect(await form.next()).toBe(false)
    expect(form.currentStep).toBe('details')
  })

  it('moves to the review step once the details are valid', async () => {
    const form = await mountFormAtStep('details')

    expect(await form.next()).toBe(true)
    expect(form.currentStep).toBe('review')
  })

  it('stays on the review step, which is the last one', async () => {
    const form = await mountFormAtStep('review')

    await form.next()

    expect(form.currentStep).toBe('review')
  })
})

describe('back', () => {
  it('moves to the previous step', async () => {
    const form = await mountFormAtStep('review')

    form.back()

    expect(form.currentStep).toBe('details')
  })

  it('stays on the general step, which is the first one', () => {
    const form = mountNewBackupRepositoryForm()

    form.back()

    expect(form.currentStep).toBe('general')
  })
})

describe('goToStep', () => {
  it('jumps to the given step', async () => {
    const form = await mountFormAtStep('review')

    form.goToStep('general')

    expect(form.currentStep).toBe('general')
    expect(form.currentStepIndex).toBe(0)
  })
})

describe('validateAndBuildPayload', () => {
  it('is undefined while no type is selected', async () => {
    expect(await mountNewBackupRepositoryForm().validateAndBuildPayload()).toBeUndefined()
  })

  it('is undefined when the general step is invalid', async () => {
    const form = mountNewBackupRepositoryForm()
    await selectBackupRepositoryType(form.general, 'nfs')
    fillNfsDetails(form)

    expect(await form.validateAndBuildPayload()).toBeUndefined()
  })

  it('is undefined when the details of the selected type are invalid', async () => {
    const form = mountNewBackupRepositoryForm()
    await fillForm(form)

    expect(await form.validateAndBuildPayload()).toBeUndefined()
  })

  it.each([
    { type: 'file', detailsType: 'file', storage: {} },
    { type: 'nfs', detailsType: 'nfs', storage: {} },
    { type: 'smb', detailsType: 'smb', storage: {} },
    { type: 's3', detailsType: 's3', storage: { useVhdDirectory: true } },
    { type: 'azure', detailsType: 'azure', storage: { useVhdDirectory: true } },
    { type: 'azurite', detailsType: 'azure', storage: { useVhdDirectory: true } },
  ] satisfies { type: BackupRepositoryType; detailsType: keyof NewForm['details']; storage: object }[])(
    'builds a $type repository from its details, with its default storage mode',
    async ({ type, detailsType, storage }) => {
      const form = mountNewBackupRepositoryForm()
      await fillForm(form, { type, details: VALID_BACKUP_REPOSITORY_DETAILS })

      expect(await form.validateAndBuildPayload()).toEqual({
        name: 'My repository',
        url: formatBackupRepositoryUrl({ ...form.details[detailsType].buildPayload().urlInfo, ...storage }),
      })
    }
  )

  it('carries the custom mount options and the selected proxy', async () => {
    const form = mountNewBackupRepositoryForm()
    await fillForm(form, { details: NFS_DETAILS })
    form.details.nfs.formData.customOptions = 'vers=4'
    form.general.formData.proxy = PROXY_ID

    expect(await form.validateAndBuildPayload()).toMatchObject({ options: 'vers=4', proxy: PROXY_ID })
  })
})
