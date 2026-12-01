import { useSmbBackupRepositoryDetailsForm } from '@/modules/backup-repository/form/details/use-smb-backup-repository-details-form.ts'
import { buildSmbBackupRepositoryDetailsPayload } from '@/modules/backup-repository/utils/xo-backup-repository-details-payload.util.ts'
import {
  COMPLETE_BACKUP_REPOSITORY_DETAILS,
  VALID_BACKUP_REPOSITORY_DETAILS,
} from '@/test/backup-repository-details.ts'
import { itBuildsPayload, itIsInvalid, itIsValid, itResets } from '@/test/form-cases.ts'
import { requiredMessage } from '@/test/form-messages.ts'
import { mountFilledFormComposable } from '@/test/mount-composable.ts'

type SmbFormData = ReturnType<typeof useSmbBackupRepositoryDetailsForm>['formData']

const VALID_FORM_DATA = VALID_BACKUP_REPOSITORY_DETAILS.smb

function mountSmbForm(formData: Partial<SmbFormData> = {}) {
  return mountFilledFormComposable(useSmbBackupRepositoryDetailsForm, formData)
}

describe('validate', () => {
  itIsInvalid([
    {
      name: 'rejects an empty share, username and password, and reports them on their fields',
      mountForm: () => mountSmbForm(),
      errors: { pathOnShare: requiredMessage(), username: requiredMessage(), password: requiredMessage() },
    },
  ])

  itIsValid([
    {
      name: 'accepts a share with credentials, without subfolder, domain or custom options',
      mountForm: () => mountSmbForm(VALID_FORM_DATA),
    },
  ])
})

describe('buildPayload', () => {
  itBuildsPayload(() => mountSmbForm(COMPLETE_BACKUP_REPOSITORY_DETAILS.smb), buildSmbBackupRepositoryDetailsPayload)
})

describe('reset', () => {
  itResets('empties every field and clears the errors', {
    mountForm: () => mountSmbForm({ subfolder: 'xo', domain: 'CORP', customOptions: 'vers=3.0' }),
    formData: { pathOnShare: '', subfolder: '', username: '', password: '', domain: '', customOptions: '' },
    clearedErrors: ['pathOnShare', 'username', 'password'],
  })
})
