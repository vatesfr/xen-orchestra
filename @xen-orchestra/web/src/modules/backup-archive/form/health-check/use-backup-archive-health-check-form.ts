import { useXoSrUtils } from '@/modules/storage-repository/composables/xo-sr-utils.composable.ts'
import {
  type FrontXoSr,
  srFields,
  useXoSrCollection,
} from '@/modules/storage-repository/remote-resources/use-xo-sr-collection.ts'
import { isSrWritable } from '@/modules/storage-repository/utils/xo-sr.util.ts'
import { useCurrentUserPrivileges } from '@/modules/user/composables/use-current-user-privileges.composable.ts'
import { required } from '@core/packages/form-validation'
import { useValidatedForm } from '@core/packages/validated-form'
import { computed, reactive } from 'vue'
import { useI18n } from 'vue-i18n'

export type BackupArchiveHealthCheckFormData = {
  sr: FrontXoSr['id'] | undefined
}

export function useBackupArchiveHealthCheckForm() {
  const { t } = useI18n()

  const formData = reactive<BackupArchiveHealthCheckFormData>({
    sr: undefined,
  })

  const { useFormSelect, useSelect, validate } = useValidatedForm(formData, {
    errors: {
      onSubmit: () => ({
        sr: { required },
      }),
    },
  })

  const { srs } = useXoSrCollection()

  const { getSrStatusIcon } = useXoSrUtils()

  const { maybeCan } = useCurrentUserPrivileges()

  const availableSrs = computed(() =>
    srs.value.filter(
      sr => isSrWritable(sr) && maybeCan({ resource: 'sr', action: 'import:vm', objects: sr, knownFields: srFields })
    )
  )

  const { id: srSelectId } = useFormSelect('sr', availableSrs, {
    searchable: true,
    required: true,
    placeholder: () => t('action:select-storage'),
    option: {
      label: 'name_label',
      value: 'id',
      properties: sr => ({ icon: getSrStatusIcon(sr) }),
    },
  })

  const srSelect = useSelect(srSelectId, () => ({ label: t('health-check-sr') }))

  // `useSelect` erases the select type: the option slots of these selects need their properties
  const srSelectBindings = computed(() => ({ ...srSelect.value, id: srSelectId }))

  async function validateAndGetSrId(): Promise<FrontXoSr['id'] | undefined> {
    const isValid = await validate()

    return isValid ? formData.sr : undefined
  }

  return {
    srSelectBindings,
    validateAndGetSrId,
  }
}
