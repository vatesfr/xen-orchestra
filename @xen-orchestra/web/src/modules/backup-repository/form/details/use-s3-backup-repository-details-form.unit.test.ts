import { useS3BackupRepositoryDetailsForm } from '@/modules/backup-repository/form/details/use-s3-backup-repository-details-form.ts'
import { buildS3BackupRepositoryDetailsPayload } from '@/modules/backup-repository/utils/xo-backup-repository-details-payload.util.ts'
import {
  COMPLETE_BACKUP_REPOSITORY_DETAILS,
  VALID_BACKUP_REPOSITORY_DETAILS,
} from '@/test/backup-repository-details.ts'
import { itBuildsPayload, itIsInvalid, itIsValid, itResets } from '@/test/form-cases.ts'
import { requiredMessage } from '@/test/form-messages.ts'
import { mountFilledFormComposable } from '@/test/mount-composable.ts'
import { nextTick } from 'vue'

type S3FormData = ReturnType<typeof useS3BackupRepositoryDetailsForm>['formData']

const VALID_FORM_DATA = VALID_BACKUP_REPOSITORY_DETAILS.s3

function mountS3Form(formData: Partial<S3FormData> = {}) {
  return mountFilledFormComposable(useS3BackupRepositoryDetailsForm, formData)
}

describe('formData', () => {
  it('stops allowing unauthorized certificates when HTTPS is turned off', async () => {
    const result = mountS3Form({ useHttps: true, allowUnauthorized: true })
    await nextTick()

    result.formData.useHttps = false
    await nextTick()

    expect(result.formData.allowUnauthorized).toBe(false)
  })
})

describe('validate', () => {
  itIsInvalid([
    {
      name: 'rejects empty required fields and reports them on their fields',
      mountForm: () => mountS3Form(),
      errors: {
        endpoint: requiredMessage(),
        region: requiredMessage(),
        accessKeyId: requiredMessage(),
        secret: requiredMessage(),
        bucket: requiredMessage(),
      },
    },
  ])

  itIsValid([
    { name: 'accepts the required fields without a path in the bucket', mountForm: () => mountS3Form(VALID_FORM_DATA) },
  ])
})

describe('buildPayload', () => {
  itBuildsPayload(() => mountS3Form(COMPLETE_BACKUP_REPOSITORY_DETAILS.s3), buildS3BackupRepositoryDetailsPayload)
})

describe('reset', () => {
  itResets('restores the initial values and clears the errors', {
    mountForm: () => mountS3Form({ useHttps: true, allowUnauthorized: true, pathInBucket: 'xo' }),
    formData: {
      endpoint: '',
      useHttps: false,
      allowUnauthorized: false,
      region: '',
      accessKeyId: '',
      secret: '',
      bucket: '',
      pathInBucket: '',
    },
    clearedErrors: ['endpoint'],
  })
})
