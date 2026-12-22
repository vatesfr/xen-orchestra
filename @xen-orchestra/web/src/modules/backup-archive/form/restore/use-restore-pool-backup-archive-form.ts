import {
  type FrontXoPool,
  poolFields,
  useXoPoolCollection,
} from '@/modules/pool/remote-resources/use-xo-pool-collection.ts'
import { useCurrentUserPrivileges } from '@/modules/user/composables/use-current-user-privileges.composable.ts'
import { required } from '@core/packages/form-validation'
import { useValidatedForm } from '@core/packages/validated-form'
import { reactive } from 'vue'
import { useI18n } from 'vue-i18n'

export type RestorePoolBackupArchiveFormData = {
  pool: FrontXoPool['id'] | undefined
}

export function useRestorePoolBackupArchiveForm() {
  const { t } = useI18n()

  const { pools } = useXoPoolCollection()

  const { cannot } = useCurrentUserPrivileges()

  const formData = reactive<RestorePoolBackupArchiveFormData>({
    pool: undefined,
  })

  const { useFormSelect, useSelect, validate } = useValidatedForm(formData, {
    errors: {
      onSubmit: () => ({
        pool: { required },
      }),
    },
  })

  const { id: poolSelectId } = useFormSelect('pool', pools, {
    searchable: true,
    required: true,
    placeholder: () => t('action:select-pool'),
    option: {
      label: 'name_label',
      value: 'id',
      restricted: pool =>
        cannot({ resource: 'pool', action: 'restore-metadata', objects: pool, knownFields: poolFields }),
    },
  })

  async function validateAndGetPoolId(): Promise<FrontXoPool['id'] | undefined> {
    const isValid = await validate()

    return isValid ? formData.pool : undefined
  }

  return {
    poolSelectBindings: useSelect(poolSelectId, () => ({ label: t('destination-pool') })),
    validateAndGetPoolId,
  }
}
