import { useBackupJobPlanningForm } from '@/modules/backup-job/form/use-backup-job-planning-form.ts'
import type { XoBackupJobReportWhen } from '@/modules/backup-job/types/xo-backup-job.type.ts'
import { createBackupJobPlanningFormData } from '@/test/backup-job-form-data.ts'
import { itIsValid, itLabels } from '@/test/form-cases.ts'
import { t } from '@/test/i18n.ts'
import { mountFormComposable } from '@/test/mount-composable.ts'

function mountPlanningForm() {
  return mountFormComposable(useBackupJobPlanningForm, createBackupJobPlanningFormData())
}

describe('bindings', () => {
  it('offers to report always, on skipped items and failures, on errors only or never', () => {
    const form = mountPlanningForm()

    expect(form.bindings.reportWhen.options).toEqual([
      { label: form.t('report-when:always'), value: 'always' },
      { label: form.t('report-when:skipped-and-failure'), value: 'failure' },
      { label: form.t('report-when:error'), value: 'error' },
      { label: form.t('report-when:never'), value: 'never' },
    ])
  })

  it('binds the report when field to the form data', () => {
    const form = mountPlanningForm()

    form.bindings.reportWhen['onUpdate:modelValue']('never')

    expect(form.formData.reportWhen).toBe('never')
  })
})

describe('getReportWhenLabel', () => {
  itLabels(mountPlanningForm, (form, reportWhen: XoBackupJobReportWhen) => form.getReportWhenLabel(reportWhen), [
    ['always', t('report-when:always')],
    ['failure', t('report-when:skipped-and-failure')],
    ['error', t('report-when:error')],
    ['never', t('report-when:never')],
  ])
})

describe('validate', () => {
  itIsValid([{ name: 'accepts the default planning', mountForm: mountPlanningForm }])
})
