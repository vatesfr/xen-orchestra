import { useXoPbdCollection } from '@/modules/pbd/remote-resources/use-xo-pbd-collection.ts'
import { getPbdsConnectionStatus } from '@/modules/pbd/utils/xo-pbd.util.ts'
import { useXoSrUtils } from '@/modules/storage-repository/composables/xo-sr-utils.composable.ts'
import {
  type FrontXoSr,
  useXoSrCollection,
} from '@/modules/storage-repository/remote-resources/use-xo-sr-collection.ts'
import {
  isIsoSrOfPool,
  isSrReachableFromHost,
  isWritableSrOfPool,
} from '@/modules/storage-repository/utils/xo-sr.util.ts'
import { useXoVbdCollection } from '@/modules/vbd/remote-resources/use-xo-vbd-collection.ts'
import type { FrontXoVdi } from '@/modules/vdi/remote-resources/use-xo-vdi-collection.ts'
import {
  getTargetHostId,
  getTargetPoolId,
  getTargetVm,
  isIsoSrTarget,
  type VdiTarget,
} from '@/modules/vdi/utils/vdi-target.util.ts'
import { useXoVmDisksSrs } from '@/modules/vm/composables/xo-vm-disks-srs.composable.ts'
import type { InputWrapperMessage } from '@core/components/input-wrapper/VtsInputWrapper.vue'
import { objectIcon } from '@core/icons'
import {
  type FormValidationConfig,
  mergeValidationConfigs,
  required,
  withMessage,
} from '@core/packages/form-validation'
import { useValidatedForm } from '@core/packages/validated-form'
import { toComputed } from '@core/utils/to-computed.util.ts'
import { computed, type MaybeRefOrGetter } from 'vue'
import { useI18n } from 'vue-i18n'

export type BaseVdiFormData = {
  sr: FrontXoSr['id'] | undefined
}

type VdiFormBaseOptions<T extends Record<string, unknown>> = {
  validation?: FormValidationConfig<T>
  isSrSelectable?: (sr: FrontXoSr) => boolean
}

export function useVdiFormBase<T extends BaseVdiFormData & Record<string, unknown>>(
  rawTarget: MaybeRefOrGetter<VdiTarget>,
  formData: T,
  { validation, isSrSelectable = () => true }: VdiFormBaseOptions<T> = {}
) {
  const { t } = useI18n()

  const target = toComputed(rawTarget)

  const vm = computed(() => getTargetVm(target.value))

  const poolId = computed(() => getTargetPoolId(target.value))

  const baseConfig: FormValidationConfig<BaseVdiFormData> = {
    errors: {
      onSubmit: () => ({
        sr: { required: withMessage(required, () => t('sr-required')) },
      }),
    },
  }

  const { useField, useFormSelect, useSelect, validate } = useValidatedForm(
    formData,
    mergeValidationConfigs(baseConfig, validation)
  )

  const { srs, useGetSrById } = useXoSrCollection()
  const { useGetVbdsByIds } = useXoVbdCollection()

  const { getSrSelectLabel } = useXoSrUtils()

  const { srs: vmVdiSrs } = useXoVmDisksSrs(vm)

  // An ISO SR target can only be swapped for another ISO SR
  const isAvailableSrOfPool = computed(() => (isIsoSrTarget(target.value) ? isIsoSrOfPool : isWritableSrOfPool))

  const hostId = computed(() => getTargetHostId(target.value))

  const availableSrs = computed(() =>
    srs.value.filter(
      sr =>
        isAvailableSrOfPool.value(sr, poolId.value) &&
        (hostId.value === undefined || isSrReachableFromHost(sr, hostId.value)) &&
        isSrSelectable(sr)
    )
  )

  const vmVbds = useGetVbdsByIds(() => vm.value?.$VBDs ?? [])

  const attachedVdiIds = computed(
    () => new Set(vmVbds.value.flatMap(vbd => (vbd.VDI ? [vbd.VDI as FrontXoVdi['id']] : [])))
  )

  const requiredHost = computed(() => {
    let host: FrontXoSr['$container'] | undefined

    for (const sr of vmVdiSrs.value) {
      if (sr.shared) {
        continue
      }

      if (host === undefined) {
        host = sr.$container
      } else if (host !== sr.$container) {
        return undefined
      }
    }

    return host
  })

  const selectedSr = useGetSrById(() => formData.sr)

  const srWarning = computed<InputWrapperMessage | undefined>(() => {
    const sr = selectedSr.value

    if (!sr || requiredHost.value === undefined || isSrReachableFromHost(sr, requiredHost.value)) {
      return undefined
    }

    return { content: t('warning:vdi-sr'), accent: 'warning' }
  })

  const { pbdsBySr } = useXoPbdCollection()

  const { id: srSelectId } = useFormSelect('sr', availableSrs, {
    searchable: true,
    required: true,
    option: {
      label: sr => getSrSelectLabel(sr),
      value: 'id',
      properties: sr => ({ icon: objectIcon('sr', getPbdsConnectionStatus(pbdsBySr.value.get(sr.id) ?? [])) }),
    },
  })

  const srSelectBindings = useSelect(srSelectId, () => ({
    label: t('storage-repository'),
    ...(srWarning.value !== undefined && { warning: srWarning.value }),
  }))

  return {
    useField,
    useFormSelect,
    useSelect,
    validate,
    vm,
    attachedVdiIds,
    selectedSr,
    srSelectBindings,
  }
}
