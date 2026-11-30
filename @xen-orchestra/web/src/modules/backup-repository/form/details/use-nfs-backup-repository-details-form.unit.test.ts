import { useNfsBackupRepositoryDetailsForm } from '@/modules/backup-repository/form/details/use-nfs-backup-repository-details-form.ts'
import { NFS_DEFAULT_PORT } from '@/modules/backup-repository/utils/xo-backup-repository-details-payload.util.ts'
import { itIsInvalid, itIsValid, itResets } from '@/test/form-cases.ts'
import { requiredMessage } from '@/test/form-messages.ts'
import { t } from '@/test/i18n.ts'
import { mountFilledFormComposable } from '@/test/mount-composable.ts'
import { dangerMessage } from '@core-test/field-messages.ts'

type NfsFormData = ReturnType<typeof useNfsBackupRepositoryDetailsForm>['formData']

const VALID_FORM_DATA = {
  host: '192.168.1.10',
  path: '/exports/backups',
} satisfies Partial<NfsFormData>

function mountNfsForm(formData: Partial<NfsFormData> = {}) {
  return mountFilledFormComposable(useNfsBackupRepositoryDetailsForm, formData)
}

describe('validate', () => {
  itIsInvalid([
    {
      name: 'rejects an empty host and an empty path, and reports them on their fields',
      mountForm: () => mountNfsForm(),
      errors: { host: requiredMessage(), path: requiredMessage() },
    },
    ...['0', '65536', '20a49', '-1'].map(port => ({
      name: `rejects the invalid port ${port}`,
      mountForm: () => mountNfsForm({ ...VALID_FORM_DATA, port }),
      errors: { port: dangerMessage(t('invalid-port')) },
    })),
  ])

  itIsValid([
    { name: 'accepts a host and a path without a port', mountForm: () => mountNfsForm(VALID_FORM_DATA) },
    ...['1', '2049', '65535'].map(port => ({
      name: `accepts the valid port ${port}`,
      mountForm: () => mountNfsForm({ ...VALID_FORM_DATA, port }),
    })),
    {
      name: 'accepts the mixed value of a port which differs between the edited repositories',
      mountForm: () => mountNfsForm({ ...VALID_FORM_DATA, port: t('mixed-value') }),
    },
  ])
})

describe('buildPayload', () => {
  it('describes an NFS repository with its port and custom options', () => {
    const result = mountNfsForm({ ...VALID_FORM_DATA, port: '2050', customOptions: 'vers=4' })

    expect(result.buildPayload()).toEqual({
      urlInfo: { type: 'nfs', host: '192.168.1.10', port: '2050', path: '/exports/backups' },
      options: 'vers=4',
    })
  })

  it('falls back to the default NFS port when none is given', () => {
    const result = mountNfsForm(VALID_FORM_DATA)

    expect(result.buildPayload().urlInfo.port).toBe(NFS_DEFAULT_PORT)
  })

  it('leaves the options out when no custom option is given', () => {
    const result = mountNfsForm(VALID_FORM_DATA)

    expect(result.buildPayload()).not.toHaveProperty('options')
  })
})

itResets('empties every field and clears the errors', {
  mountForm: () => mountNfsForm({ port: '70000', customOptions: 'vers=4' }),
  formData: { host: '', port: '', path: '', customOptions: '' },
  clearedErrors: ['host', 'port', 'path'],
})
