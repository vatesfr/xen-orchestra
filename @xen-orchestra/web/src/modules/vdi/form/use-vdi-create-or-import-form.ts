import { useVdiSourcePrivileges } from '@/modules/vdi/composables/use-vdi-source-privileges.composable.ts'
import { useImportVdiFileForm } from '@/modules/vdi/form/import/use-import-vdi-file-form.ts'
import { useImportVdiUrlForm } from '@/modules/vdi/form/import/use-import-vdi-url-form.ts'
import { useNewVdiForm } from '@/modules/vdi/form/new/use-new-vdi-form.ts'
import { type BaseVdiFormData, useVdiFormBase } from '@/modules/vdi/form/use-vdi-form-base.ts'
import type { NewVdiPayload, VdiBasePayload } from '@/modules/vdi/jobs/xo-vdi-create.job.ts'
import type { ImportVdiFromUrlPayload } from '@/modules/vdi/jobs/xo-vdi-import-from-url.job.ts'
import type { ImportVdiPayload } from '@/modules/vdi/jobs/xo-vdi-import.job.ts'
import { getTargetSources, getTargetSr, type VdiTarget } from '@/modules/vdi/utils/vdi-target.util.ts'
import { VDI_SOURCE } from '@/shared/constants.ts'
import { required, withMessage } from '@core/packages/form-validation'
import { whenever } from '@vueuse/core'
import { computed, type MaybeRefOrGetter, reactive, toRef, toValue } from 'vue'
import { useI18n } from 'vue-i18n'

export type VdiFormSource = (typeof VDI_SOURCE)[keyof typeof VDI_SOURCE]

export type VdiSourceDisabledReasons = Partial<Record<VdiFormSource, string>>

export type VdiCreateOrImportPayload =
  | { source: typeof VDI_SOURCE.EMPTY; payload: NewVdiPayload }
  | { source: typeof VDI_SOURCE.FILE; payload: ImportVdiPayload }
  | { source: typeof VDI_SOURCE.URL; payload: ImportVdiFromUrlPayload }

type VdiCreateOrImportFormData = BaseVdiFormData & {
  source: VdiFormSource
  name_label: string
  name_description: string
}

// The fields every source shares, and one form per source for its own fields, each keeping its values
export function useVdiCreateOrImportForm(target: MaybeRefOrGetter<VdiTarget>) {
  const { t } = useI18n()

  const { canUseSourceOnSr, restrictedSources } = useVdiSourcePrivileges(target)

  const targetSources = getTargetSources(toValue(target))

  // A source the target cannot take is refused whatever the privileges: that reason comes first
  function getSourceDisabledReason(source: VdiFormSource) {
    if (!targetSources.includes(source)) {
      return source === VDI_SOURCE.URL ? t('only-available-for-iso-srs') : t('not-available-for-iso-srs')
    }

    return restrictedSources.value.includes(source) ? t('permission-required') : undefined
  }

  const sourceDisabledReasons = computed<VdiSourceDisabledReasons>(() => ({
    [VDI_SOURCE.EMPTY]: getSourceDisabledReason(VDI_SOURCE.EMPTY),
    [VDI_SOURCE.FILE]: getSourceDisabledReason(VDI_SOURCE.FILE),
    [VDI_SOURCE.URL]: getSourceDisabledReason(VDI_SOURCE.URL),
  }))

  const defaultSource = targetSources.find(source => !restrictedSources.value.includes(source)) ?? targetSources[0]

  // An SR target is only the default SR: the user can pick another one
  function getDefaultSrId() {
    const sr = getTargetSr(toValue(target))

    if (sr === undefined || !canUseSourceOnSr(defaultSource, sr)) {
      return undefined
    }

    return sr.id
  }

  const formData = reactive<VdiCreateOrImportFormData>({
    // Only the first source: the user picks the next ones
    source: defaultSource,
    sr: getDefaultSrId(),
    name_label: '',
    name_description: '',
  })

  const { useField, validate, vm, selectedSr, srSelectBindings } = useVdiFormBase(target, formData, {
    validation: {
      errors: {
        onSubmit: () => ({
          name_label: { required: withMessage(required, () => t('name-required')) },
        }),
      },
    },
    isSrSelectable: sr => canUseSourceOnSr(formData.source, sr),
  })

  const isSelectedSrRestricted = computed(
    () => selectedSr.value !== undefined && !canUseSourceOnSr(formData.source, selectedSr.value)
  )

  whenever(isSelectedSrRestricted, () => {
    formData.sr = undefined
  })

  const nameLabel = toRef(formData, 'name_label')

  const sourceForms = {
    [VDI_SOURCE.EMPTY]: useNewVdiForm(vm),
    [VDI_SOURCE.FILE]: useImportVdiFileForm(nameLabel),
    [VDI_SOURCE.URL]: useImportVdiUrlForm(nameLabel),
  }

  async function validateAndBuildPayload(): Promise<VdiCreateOrImportPayload | undefined> {
    const [isValid, isSourceValid] = await Promise.all([validate(), sourceForms[formData.source].validate()])

    if (!isValid || !isSourceValid) {
      return undefined
    }

    const shared: VdiBasePayload = {
      srId: formData.sr!,
      name_label: formData.name_label,
      ...(vm.value !== undefined && { vm: vm.value.id }),
      ...(formData.name_description !== '' && { name_description: formData.name_description }),
    }

    if (formData.source === VDI_SOURCE.FILE) {
      return { source: VDI_SOURCE.FILE, payload: sourceForms.file.buildPayload(shared) }
    }

    if (formData.source === VDI_SOURCE.URL) {
      return { source: VDI_SOURCE.URL, payload: sourceForms.url.buildPayload(shared) }
    }

    return { source: VDI_SOURCE.EMPTY, payload: sourceForms.empty.buildPayload(shared) }
  }

  return {
    source: toRef(formData, 'source'),
    sourceDisabledReasons,
    srSelectBindings,
    nameInputBindings: useField('name_label', () => ({ label: t('vdi-name'), required: true })),
    descriptionInputBindings: useField('name_description', () => ({ label: t('vdi-description') })),
    sourceForms,
    validateAndBuildPayload,
  }
}
