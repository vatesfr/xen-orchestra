import { useAzureBackupRepositoryDetailsForm } from '@/modules/backup-repository/form/details/use-azure-backup-repository-details-form.ts'
import { buildAzureBackupRepositoryDetailsPayload } from '@/modules/backup-repository/utils/xo-backup-repository-details-payload.util.ts'
import {
  COMPLETE_BACKUP_REPOSITORY_DETAILS,
  VALID_BACKUP_REPOSITORY_DETAILS,
} from '@/test/backup-repository-details.ts'
import { itBuildsPayload, itIsInvalid, itIsValid, itResets } from '@/test/form-cases.ts'
import { requiredMessage } from '@/test/form-messages.ts'
import { mountComposable, mountFilledFormComposable } from '@/test/mount-composable.ts'
import { ref } from 'vue'
import type { BackupRepositoryType } from 'xo-remote-parser'

type AzureFormData = ReturnType<typeof useAzureBackupRepositoryDetailsForm>['formData']

const VALID_FORM_DATA = VALID_BACKUP_REPOSITORY_DETAILS.azure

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
  itBuildsPayload(
    () => mountAzureForm(COMPLETE_BACKUP_REPOSITORY_DETAILS.azure, 'azurite'),
    formData => buildAzureBackupRepositoryDetailsPayload(formData, 'azurite')
  )

  it('follows the selected type', () => {
    const type = ref<BackupRepositoryType>('azure')
    const { wrapper } = mountComposable(() => useAzureBackupRepositoryDetailsForm(type))

    type.value = 'azurite'

    expect(wrapper.vm.buildPayload().urlInfo.type).toBe('azurite')
  })
})

describe('reset', () => {
  itResets('restores the initial values and clears the errors', {
    mountForm: () => mountAzureForm({ useHttps: false, pathInContainer: 'xo' }),
    formData: { hostName: '', useHttps: true, accountName: '', key: '', containerName: '', pathInContainer: '' },
    clearedErrors: ['hostName'],
  })
})
