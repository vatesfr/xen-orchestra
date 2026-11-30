import { useAzureBackupRepositoryDetailsForm } from '@/modules/backup-repository/form/details/use-azure-backup-repository-details-form.ts'
import { itIsInvalid, itIsValid, itResets } from '@/test/form-cases.ts'
import { requiredMessage } from '@/test/form-messages.ts'
import { mountComposable, mountFilledFormComposable } from '@/test/mount-composable.ts'
import { ref } from 'vue'
import type { BackupRepositoryType } from 'xo-remote-parser'

type AzureFormData = ReturnType<typeof useAzureBackupRepositoryDetailsForm>['formData']

const VALID_FORM_DATA = {
  hostName: 'account.blob.core.windows.net',
  accountName: 'account',
  key: 'account-key',
  containerName: 'backups',
} satisfies Partial<AzureFormData>

function mountAzureForm(formData: Partial<AzureFormData> = {}, type: BackupRepositoryType = 'azure') {
  return mountFilledFormComposable(() => useAzureBackupRepositoryDetailsForm(type), formData)
}

describe('validate', () => {
  itIsInvalid([
    {
      name: 'rejects empty required fields and reports them on their fields',
      mountForm: () => mountAzureForm(),
      errors: {
        hostName: requiredMessage(),
        accountName: requiredMessage(),
        key: requiredMessage(),
        containerName: requiredMessage(),
      },
    },
  ])

  itIsValid([
    {
      name: 'accepts the required fields without a path in the container',
      mountForm: () => mountAzureForm(VALID_FORM_DATA),
    },
  ])
})

describe('buildPayload', () => {
  it('describes an Azure repository over HTTPS by default', () => {
    const result = mountAzureForm({ ...VALID_FORM_DATA, pathInContainer: 'xo/vms' })

    expect(result.buildPayload()).toEqual({
      urlInfo: {
        type: 'azure',
        protocol: 'https',
        host: 'account.blob.core.windows.net',
        path: 'backups/xo/vms',
        username: 'account',
        password: 'account-key',
      },
    })
  })

  it('describes an Azurite repository when the type is azurite', () => {
    const result = mountAzureForm(VALID_FORM_DATA, 'azurite')

    expect(result.buildPayload().urlInfo.type).toBe('azurite')
  })

  it('uses HTTP when HTTPS is turned off', () => {
    const result = mountAzureForm({ ...VALID_FORM_DATA, useHttps: false }, 'azurite')

    expect(result.buildPayload().urlInfo.protocol).toBe('http')
  })

  it('follows the selected type', () => {
    const type = ref<BackupRepositoryType>('azure')
    const { wrapper } = mountComposable(() => useAzureBackupRepositoryDetailsForm(type))

    type.value = 'azurite'

    expect(wrapper.vm.buildPayload().urlInfo.type).toBe('azurite')
  })
})

itResets('restores the initial values and clears the errors', {
  mountForm: () => mountAzureForm({ useHttps: false, pathInContainer: 'xo' }),
  formData: { hostName: '', useHttps: true, accountName: '', key: '', containerName: '', pathInContainer: '' },
  clearedErrors: ['hostName'],
})
