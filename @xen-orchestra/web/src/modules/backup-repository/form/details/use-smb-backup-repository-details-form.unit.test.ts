import { useSmbBackupRepositoryDetailsForm } from '@/modules/backup-repository/form/details/use-smb-backup-repository-details-form.ts'
import { SMB_DEFAULT_DOMAIN } from '@/modules/backup-repository/utils/xo-backup-repository-details-payload.util.ts'
import { itIsInvalid, itIsValid, itResets } from '@/test/form-cases.ts'
import { requiredMessage } from '@/test/form-messages.ts'
import { mountFilledFormComposable } from '@/test/mount-composable.ts'

type SmbFormData = ReturnType<typeof useSmbBackupRepositoryDetailsForm>['formData']

const VALID_FORM_DATA = {
  pathOnShare: 'nas\\backups',
  username: 'admin',
  password: 'secret',
} satisfies Partial<SmbFormData>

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
  it('describes an SMB repository with its domain and custom options', () => {
    const result = mountSmbForm({
      ...VALID_FORM_DATA,
      subfolder: 'xo\\vms',
      domain: 'CORP',
      customOptions: 'vers=3.0',
    })

    expect(result.buildPayload()).toEqual({
      urlInfo: {
        type: 'smb',
        host: 'nas\\backups',
        path: 'xo\\vms',
        domain: 'CORP',
        username: 'admin',
        password: 'secret',
      },
      options: 'vers=3.0',
    })
  })

  it('falls back to the default SMB domain when none is given', () => {
    const result = mountSmbForm(VALID_FORM_DATA)

    expect(result.buildPayload().urlInfo.domain).toBe(SMB_DEFAULT_DOMAIN)
  })

  it('leaves the options out when no custom option is given', () => {
    const result = mountSmbForm(VALID_FORM_DATA)

    expect(result.buildPayload()).not.toHaveProperty('options')
  })
})

itResets('empties every field and clears the errors', {
  mountForm: () => mountSmbForm({ subfolder: 'xo', domain: 'CORP', customOptions: 'vers=3.0' }),
  formData: { pathOnShare: '', subfolder: '', username: '', password: '', domain: '', customOptions: '' },
  clearedErrors: ['pathOnShare', 'username', 'password'],
})
