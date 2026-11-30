import BackupRepositoryGeneralStep from '@/modules/backup-repository/components/form/steps/BackupRepositoryGeneralStep.vue'
import {
  type BackupRepositoryGeneralFormData,
  type BackupRepositoryGeneralFormOptions,
  useBackupRepositoryGeneralForm,
} from '@/modules/backup-repository/form/use-backup-repository-general-form.ts'
import { mountFormComponent } from '@/test/mount-with-setup.ts'
import { h } from 'vue'

/** The general form data of a new backup repository, nothing filled in, with `overrides` applied. */
export function createBrGeneralFormData(
  overrides: Partial<BackupRepositoryGeneralFormData> = {}
): BackupRepositoryGeneralFormData {
  return {
    name: '',
    type: undefined,
    backupFormat: undefined,
    proxy: undefined,
    encrypted: false,
    encryptionKey: '',
    ...overrides,
  }
}

/**
 * Mounts `BackupRepositoryGeneralStep` on the general form built from `formData` and the form options
 * (edit, multi-edit…), returning the mount and the form data it edits.
 */
export function mountBrGeneralStep(
  formData: Partial<BackupRepositoryGeneralFormData> = {},
  { hideEncryption = false, ...formOptions }: BackupRepositoryGeneralFormOptions & { hideEncryption?: boolean } = {}
) {
  return mountFormComponent(
    data => useBackupRepositoryGeneralForm(data, formOptions),
    createBrGeneralFormData(formData),
    ({ bindings }) => h(BackupRepositoryGeneralStep, { bindings, hideEncryption }),
    { attachTo: document.body }
  )
}
