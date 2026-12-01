import { useNfsBackupRepositoryDetailsForm } from '@/modules/backup-repository/form/details/use-nfs-backup-repository-details-form.ts'
import { buildNfsBackupRepositoryDetailsPayload } from '@/modules/backup-repository/utils/xo-backup-repository-details-payload.util.ts'
import {
  COMPLETE_BACKUP_REPOSITORY_DETAILS,
  VALID_BACKUP_REPOSITORY_DETAILS,
} from '@/test/backup-repository-details.ts'
import { itBuildsPayload, itIsInvalid, itIsValid, itResets } from '@/test/form-cases.ts'
import { requiredMessage } from '@/test/form-messages.ts'
import { t } from '@/test/i18n.ts'
import { mountFilledFormComposable } from '@/test/mount-composable.ts'
import { dangerMessage } from '@core-test/field-messages.ts'

type NfsFormData = ReturnType<typeof useNfsBackupRepositoryDetailsForm>['formData']

const VALID_FORM_DATA = VALID_BACKUP_REPOSITORY_DETAILS.nfs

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
  itBuildsPayload(() => mountNfsForm(COMPLETE_BACKUP_REPOSITORY_DETAILS.nfs), buildNfsBackupRepositoryDetailsPayload)
})

describe('reset', () => {
  itResets('empties every field and clears the errors', {
    mountForm: () => mountNfsForm({ port: '70000', customOptions: 'vers=4' }),
    formData: { host: '', port: '', path: '', customOptions: '' },
    clearedErrors: ['host', 'port', 'path'],
  })
})
