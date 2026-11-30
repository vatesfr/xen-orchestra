import { useS3BackupRepositoryDetailsForm } from '@/modules/backup-repository/form/details/use-s3-backup-repository-details-form.ts'
import { itIsInvalid, itIsValid, itResets } from '@/test/form-cases.ts'
import { requiredMessage } from '@/test/form-messages.ts'
import { mountFilledFormComposable } from '@/test/mount-composable.ts'
import { nextTick } from 'vue'

type S3FormData = ReturnType<typeof useS3BackupRepositoryDetailsForm>['formData']

const VALID_FORM_DATA = {
  endpoint: 's3.us-east-2.amazonaws.com',
  region: 'us-east-2',
  accessKeyId: 'access-key',
  secret: 'secret-key',
  bucket: 'backups',
} satisfies Partial<S3FormData>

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
  it('describes an S3 repository over HTTP by default', () => {
    const result = mountS3Form({ ...VALID_FORM_DATA, pathInBucket: 'xo/vms' })

    expect(result.buildPayload()).toEqual({
      urlInfo: {
        type: 's3',
        protocol: 'http',
        host: 's3.us-east-2.amazonaws.com',
        path: 'backups/xo/vms',
        region: 'us-east-2',
        username: 'access-key',
        password: 'secret-key',
      },
    })
  })

  it('uses HTTPS when it is turned on', () => {
    const result = mountS3Form({ ...VALID_FORM_DATA, useHttps: true })

    expect(result.buildPayload().urlInfo.protocol).toBe('https')
  })

  it('leaves allowUnauthorized out unless it is turned on', () => {
    const result = mountS3Form({ ...VALID_FORM_DATA, useHttps: true })

    expect(result.buildPayload().urlInfo).not.toHaveProperty('allowUnauthorized')
  })

  it('allows unauthorized certificates when it is turned on', () => {
    const result = mountS3Form({ ...VALID_FORM_DATA, useHttps: true, allowUnauthorized: true })

    expect(result.buildPayload().urlInfo.allowUnauthorized).toBe(true)
  })
})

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
