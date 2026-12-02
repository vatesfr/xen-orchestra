import {
  type BackupJobHealthCheckSchedule,
  type BackupJobTargetHealthCheckFormData,
  useBackupJobTargetHealthCheckForm,
} from '@/modules/backup-job/form/target/use-backup-job-target-health-check-form.ts'
import type { FrontXoSr } from '@/modules/storage-repository/remote-resources/use-xo-sr-collection.ts'
import { createBackupJobTargetHealthCheckFormData } from '@/test/backup-job-form-data.ts'
import { createSr } from '@/test/create-sr.ts'
import { itIsInvalid, itIsValid, itLabels } from '@/test/form-cases.ts'
import { t } from '@/test/i18n.ts'
import { mockXoCollections, xoCollectionsMock } from '@/test/mock-xo-collections.ts'
import { mockXoVmCollection } from '@/test/mock-xo-vm-collection.ts'
import { mountFormComposable } from '@/test/mount-composable.ts'
import { dangerMessage } from '@core-test/field-messages.ts'
import { ref } from 'vue'

const SR_ID = 'sr-1' as FrontXoSr['id']

// A health check run on every backup, on that SR
const HEALTH_CHECK_ON_SR = { healthCheckEnabled: true, healthCheckSr: SR_ID }

mockXoCollections('sr', 'pbd', 'host')

mockXoVmCollection()

beforeEach(() => {
  xoCollectionsMock.srs.value = [createSr({ id: SR_ID })]
})

function mountHealthCheckForm(formData: Partial<BackupJobTargetHealthCheckFormData> = {}, isActive = true) {
  return mountFormComposable(
    data => useBackupJobTargetHealthCheckForm(data, ref(isActive)),
    createBackupJobTargetHealthCheckFormData({ ...HEALTH_CHECK_ON_SR, ...formData })
  )
}

describe('validate', () => {
  itIsValid([
    { name: 'accepts a health check on every run', mountForm: () => mountHealthCheckForm() },
    {
      name: 'accepts a disabled health check without SR',
      mountForm: () => mountHealthCheckForm({ healthCheckEnabled: false, healthCheckSr: undefined }),
    },
    {
      name: 'ignores the health check when the section is hidden',
      mountForm: () => mountHealthCheckForm({ healthCheckSr: undefined }, false),
    },
    {
      name: 'accepts a dynamic health check on a day of the month',
      mountForm: () =>
        mountHealthCheckForm({ healthCheckSchedule: 'dynamic', healthCheckMonthDays: [1], healthCheckHours: [2] }),
    },
  ])

  itIsInvalid([
    {
      name: 'requires the health check SR',
      mountForm: () => mountHealthCheckForm({ healthCheckSr: undefined }),
      errors: { healthCheckSr: dangerMessage(t('health-check-sr-mandatory')) },
    },
    {
      name: 'requires the timeout',
      mountForm: () => mountHealthCheckForm({ healthCheckTimeout: undefined }),
      errors: { healthCheckTimeout: dangerMessage(t('health-check-timeout-mandatory')) },
    },
    {
      name: 'requires a timeout of at least 1 minute',
      mountForm: () => mountHealthCheckForm({ healthCheckTimeout: 0 }),
      errors: { healthCheckTimeout: dangerMessage(t('must-be-at-least-n', { n: 1 })) },
    },
    {
      name: 'requires an hour and a day for a dynamic health check',
      mountForm: () => mountHealthCheckForm({ healthCheckSchedule: 'dynamic' }),
      errors: {
        healthCheckMonthDays: dangerMessage(t('select-at-least-one-day')),
        healthCheckHours: dangerMessage(t('select-at-least-one-hour')),
      },
    },
  ])
})

describe('getScheduleLabel', () => {
  itLabels(mountHealthCheckForm, (form, schedule: BackupJobHealthCheckSchedule) => form.getScheduleLabel(schedule), [
    ['always', t('always')],
    ['dynamic', t('dynamic-selection')],
  ])
})
