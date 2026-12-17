import { useXoBackupRepositoryTypeLabel } from '@/modules/backup-repository/composables/use-xo-backup-repository-type-label.composable.ts'
import type { XoBackupFormat } from '@/modules/backup-repository/types/xo-backup-repository.type.ts'
import { type FrontXoProxy, useXoProxyCollection } from '@/modules/proxy/remote-resources/use-xo-proxy-collection.ts'
import type { InputType } from '@core/components/ui/input/UiInput.vue'
import { type FormValidationConfig, mergeValidationConfigs, required, requiredIf } from '@core/packages/form-validation'
import { useValidatedForm } from '@core/packages/validated-form'
import { computed, reactive, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { BACKUP_REPOSITORY_TYPE, type BackupRepositoryType, type BackupRepositoryUrlOptions } from 'xo-remote-parser'

export type BackupRepositoryGeneralFormData = {
  name: string
  type: BackupRepositoryType | undefined
  backupFormat: XoBackupFormat | undefined
  proxy: FrontXoProxy['id'] | null | undefined
  encrypted: boolean
  encryptionKey: string
}

export type BackupRepositoryGeneralFormOptions = {
  isEditing?: boolean
  isMultiEdit?: boolean
  // Fields whose values differ between the edited BRs (multi-edition)
  mixedFields?: (keyof BackupRepositoryGeneralFormData)[]
  extraConfig?: FormValidationConfig<BackupRepositoryGeneralFormData>
}

export const ENCRYPTION_KEY_LENGTH = 32
export const ENCRYPTION_KEY_REGEX = new RegExp(`^[0-9a-f]{${ENCRYPTION_KEY_LENGTH}}$`, 'i')

const BACKUP_FORMAT_DOC_URL = 'https://docs.xen-orchestra.com/backups-and-dr/backup-types/incremental_backups#backup-format'

const MIXED_OPTION_ID = '__MIXED__'

const BLOCK_ONLY_TYPES: BackupRepositoryType[] = ['azure', 'azurite', 's3']

export type BackupRepositoryGeneralForm = ReturnType<typeof useBackupRepositoryGeneralForm>

export function useBackupRepositoryGeneralForm(
  formData: BackupRepositoryGeneralFormData,
  { isEditing = false, isMultiEdit = false, mixedFields = [], extraConfig }: BackupRepositoryGeneralFormOptions = {}
) {
  const { t } = useI18n()

  const { getBackupRepositoryTypeLabel } = useXoBackupRepositoryTypeLabel()

  const { proxies } = useXoProxyCollection()

  const baseConfig: FormValidationConfig<BackupRepositoryGeneralFormData> = {
    errors: {
      onSubmit: () => ({
        name: { required },
        type: isMultiEdit ? {} : { required },
        backupFormat: isMultiEdit ? {} : { required },
        encryptionKey: {
          requiredIf: requiredIf(() => formData.encrypted),
        },
      }),
    },
  }

  const { useField, useFormSelect, useSelect, validate } = useValidatedForm(
    formData,
    mergeValidationConfigs(baseConfig, extraConfig)
  )

  const encryptionKeyInputType: InputType = isEditing ? 'password' : 'text'

  const isBackupFormatLocked = computed(() => formData.type !== undefined && BLOCK_ONLY_TYPES.includes(formData.type))

  const isEncryptionAvailable = computed(() => formData.backupFormat === 'block')

  watch(isBackupFormatLocked, isLocked => {
    formData.backupFormat = isLocked ? 'block' : undefined
  })

  watch(isEncryptionAvailable, isAvailable => {
    if (!isAvailable) {
      formData.encrypted = false
    }
  })

  watch(
    () => formData.encrypted,
    encrypted => {
      if (!encrypted) {
        formData.encryptionKey = ''
      }
    }
  )

  // In multi-edition, a select whose value differs between the BRs shows a "[Mixed]" option (undefined value),
  // which keeps the value of each BR
  function isMixed(field: keyof BackupRepositoryGeneralFormData) {
    return isMultiEdit && mixedFields.includes(field)
  }

  const mixedOption = { id: MIXED_OPTION_ID, label: t('mixed-value'), value: undefined }

  const typeOptions = [
    ...(isMixed('type') ? [mixedOption] : []),
    ...Object.values(BACKUP_REPOSITORY_TYPE).map(type => ({
      id: type,
      label: getBackupRepositoryTypeLabel(type),
      value: type,
    })),
  ]

  const { id: typeSelectId } = useFormSelect('type', typeOptions, {
    required: true,
    disabled: () => isEditing,
    option: { label: 'label', value: 'value' },
  })

  const backupFormatLabels = computed<Record<XoBackupFormat, string>>(() => ({
    block: t('block-based'),
    vhd: t('vhd-file'),
  }))

  function getBackupFormatLabel(format: XoBackupFormat | undefined): string | undefined {
    return format !== undefined ? backupFormatLabels.value[format] : undefined
  }

  const backupFormatOptions = computed(() => [
    ...(isMixed('backupFormat') ? [{ ...mixedOption, hint: undefined }] : []),
    { id: 'block', label: backupFormatLabels.value.block, value: 'block', hint: t('block-based-hint') },
    { id: 'vhd', label: backupFormatLabels.value.vhd, value: 'vhd', hint: t('vhd-file-hint') },
  ])

  const { id: backupFormatSelectId } = useFormSelect('backupFormat', backupFormatOptions, {
    required: true,
    // The format can't be changed in edit mode
    disabled: () => isEditing || formData.type === undefined || isBackupFormatLocked.value,
    option: { label: 'label', value: 'value', properties: source => ({ hint: source.hint }) },
  })

  const backupFormatDisabledReason = computed(() => {
    if (isEditing) {
      return t('backup-format-cannot-be-changed-after-creation')
    }

    if (formData.type === undefined) {
      return t('select-type-first')
    }

    if (isBackupFormatLocked.value) {
      return t('type-supports-block-based-backups-only')
    }

    return undefined
  })

  const encryptedDisabledReason = computed(() => {
    if (isEditing) {
      return t('encryption-cannot-be-changed-after-creation')
    }

    if (!isEncryptionAvailable.value) {
      return t('encryption-available-for-block-modes-only')
    }

    return undefined
  })

  const mixedProxyOption = { id: MIXED_OPTION_ID, name: t('mixed-value') }

  const proxyOptions = computed(() => [...(isMixed('proxy') ? [mixedProxyOption] : []), ...proxies.value])

  const { id: proxySelectId } = useFormSelect('proxy', proxyOptions, {
    searchable: true,
    emptyOption: { label: t('none'), value: isMultiEdit ? null : undefined },
    option: { label: 'name', value: source => (source === mixedProxyOption ? undefined : source.id) },
  })

  const bindings = reactive({
    name: useField('name', () => ({ label: t('name'), required: true })),
    type: useSelect(typeSelectId, () => ({
      label: t('type'),
      disabledReason: isEditing ? t('type-cannot-be-changed-after-creation') : undefined,
    })),
    backupFormat: useSelect(backupFormatSelectId, () => ({
      label: t('backup-format'),
      learnMoreUrl: BACKUP_FORMAT_DOC_URL,
      disabledReason: backupFormatDisabledReason.value,
    })),
    proxy: useSelect(proxySelectId, () => ({ label: t('proxy') })),
    encrypted: useField('encrypted', () => ({
      label: t('encrypted'),
      warning: t('encryption-key-loss-warning'),
      disabled: isEditing || !isEncryptionAvailable.value,
      disabledReason: encryptedDisabledReason.value,
    })),
    encryptionKey: useField('encryptionKey', () => ({
      label: t('key'),
      required: true,
      type: encryptionKeyInputType,
      disabled: isEditing,
      disabledReason: isEditing ? t('encryption-key-cannot-be-changed') : undefined,
      info: t('n-hexadecimal-characters', { n: ENCRYPTION_KEY_LENGTH }),
    })),
  })

  function buildUrlOptions(): BackupRepositoryUrlOptions {
    return {
      ...(formData.encrypted && { encryptionKey: formData.encryptionKey }),
      ...(formData.backupFormat === 'block' && { useVhdDirectory: true }),
    }
  }

  return { formData, bindings, validate, buildUrlOptions, getBackupFormatLabel }
}
