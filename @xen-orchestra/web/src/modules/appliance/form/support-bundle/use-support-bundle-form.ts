import {
  SUPPORT_BUNDLE_GROUPS,
  type SupportBundleGroup,
  type SupportBundlePayload,
} from '@/modules/appliance/types/support-bundle.type.ts'
import { type FrontXoPool, useXoPoolCollection } from '@/modules/pool/remote-resources/use-xo-pool-collection.ts'
import { required, withMessage } from '@core/packages/form-validation'
import { useValidatedForm } from '@core/packages/validated-form'
import { computed, reactive } from 'vue'
import { useI18n } from 'vue-i18n'

const HOUR = 60 * 60 * 1000

export type SupportBundleFormData = {
  passphrase: string
  passphraseConfirmation: string
  anonymize: boolean
  groups: SupportBundleGroup[]
  // Empty for all pools
  pools: FrontXoPool['id'][]
  // Undefined for all tasks
  tasksPeriodInHours: number | undefined
}

export function useSupportBundleForm() {
  const { t } = useI18n()

  const { pools, arePoolsReady } = useXoPoolCollection()

  const formData = reactive<SupportBundleFormData>({
    passphrase: '',
    passphraseConfirmation: '',
    anonymize: false,
    groups: [...SUPPORT_BUNDLE_GROUPS],
    pools: [],
    tasksPeriodInHours: undefined,
  })

  const { useField, useFormSelect, useSelect, validate } = useValidatedForm(formData, {
    errors: {
      onSubmit: () => ({
        passphrase: {
          required: withMessage(required, () => t('appliance:support-bundle-passphrase-required')),
        },
        passphraseConfirmation: {
          samePassphrase: withMessage(
            () => formData.passphraseConfirmation === formData.passphrase,
            () => t('appliance:support-bundle-passphrase-mismatch')
          ),
        },
        groups: {
          atLeastOne: withMessage(
            () => formData.groups.length > 0,
            () => t('appliance:support-bundle-content-required')
          ),
        },
      }),
    },
  })

  const groupLabels = computed<Record<SupportBundleGroup, string>>(() => ({
    pools: t('appliance:support-bundle-group-pools'),
    vms: t('vms'),
    xapiMessages: t('appliance:support-bundle-group-xapi-messages'),
    tasks: t('appliance:support-bundle-group-tasks'),
    backups: t('backups'),
    backupArchives: t('appliance:support-bundle-group-backup-archives'),
    users: t('appliance:support-bundle-group-users'),
    plugins: t('plugins'),
    misc: t('appliance:support-bundle-group-misc'),
  }))

  const groupOptions = computed(() =>
    SUPPORT_BUNDLE_GROUPS.map(group => ({ value: group, label: groupLabels.value[group] }))
  )

  const { id: poolsSelectId } = useFormSelect('pools', pools, {
    multiple: true,
    searchable: true,
    loading: () => !arePoolsReady.value,
    placeholder: () => t('appliance:support-bundle-all-pools'),
    option: { label: 'name_label', value: 'id' },
  })

  const tasksPeriods = computed(() => [
    { label: t('last-n-hours', 24), value: 24 },
    { label: t('last-n-days', 7), value: 7 * 24 },
    { label: t('last-n-days', 30), value: 30 * 24 },
  ])

  const { id: tasksPeriodSelectId } = useFormSelect('tasksPeriodInHours', tasksPeriods, {
    emptyOption: { label: t('appliance:support-bundle-all-tasks'), value: undefined },
    option: { id: 'value', label: 'label', value: 'value' },
  })

  const hasTasks = computed(() => formData.groups.includes('tasks'))

  function buildPayload(): SupportBundlePayload {
    const payload: SupportBundlePayload = {
      passphrase: formData.passphrase,
      anonymize: formData.anonymize,
      groups: [...formData.groups],
    }

    if (formData.pools.length > 0) {
      payload.pools = [...formData.pools]
    }

    if (hasTasks.value && formData.tasksPeriodInHours !== undefined) {
      payload.tasksSince = Date.now() - formData.tasksPeriodInHours * HOUR
    }

    return payload
  }

  async function validateAndBuildPayload(): Promise<SupportBundlePayload | undefined> {
    if (!(await validate())) {
      return undefined
    }

    return buildPayload()
  }

  return {
    passphraseInputBindings: useField('passphrase', () => ({
      label: t('appliance:support-bundle-passphrase'),
      required: true,
    })),
    passphraseConfirmationInputBindings: useField('passphraseConfirmation', () => ({
      label: t('appliance:support-bundle-passphrase-confirm'),
      required: true,
    })),
    anonymizeCheckboxBindings: useField('anonymize', () => ({
      label: t('appliance:support-bundle-anonymize'),
    })),
    groupsBindings: useField('groups', () => ({ options: groupOptions.value })),
    poolsSelectBindings: useSelect(poolsSelectId, () => ({
      label: t('pools'),
      info: t('appliance:support-bundle-pools-info'),
    })),
    tasksPeriodSelectBindings: useSelect(tasksPeriodSelectId, () => ({
      label: t('appliance:support-bundle-tasks-period'),
    })),
    hasTasks,
    validateAndBuildPayload,
  }
}
