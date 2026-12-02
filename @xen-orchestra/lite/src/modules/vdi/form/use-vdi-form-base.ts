import type { XenApiHost, XenApiSr, XenApiVm } from '@/libs/xen-api/xen-api.types.ts'
import { getPbdsConnectionStatus } from '@/modules/storage-repository/utils/pbd.util.ts'
import { getDiskVdiRefs } from '@/modules/vm/utils/vm.util.ts'
import { useHostStore } from '@/stores/xen-api/host.store.ts'
import { usePbdStore } from '@/stores/xen-api/pbd.store.ts'
import { useSrStore } from '@/stores/xen-api/sr.store.ts'
import { useVbdStore } from '@/stores/xen-api/vbd.store.ts'
import { useVdiStore } from '@/stores/xen-api/vdi.store.ts'
import type { InputWrapperMessage } from '@core/components/input-wrapper/VtsInputWrapper.vue'
import { objectIcon } from '@core/icons'
import {
  type FormValidationConfig,
  mergeValidationConfigs,
  required,
  withMessage,
} from '@core/packages/form-validation'
import { useValidatedForm } from '@core/packages/validated-form'
import { computed, type MaybeRefOrGetter, toValue } from 'vue'
import { useI18n } from 'vue-i18n'

export type BaseVdiFormData = {
  sr: XenApiSr['$ref'] | undefined
}

export function useVdiFormBase<T extends BaseVdiFormData & Record<string, unknown>>(
  formData: T,
  options: {
    // When given, warn if the selected SR is local to a host that doesn't hold the VM's other disks
    vm?: MaybeRefOrGetter<XenApiVm>
    excludedSrRef?: MaybeRefOrGetter<XenApiSr['$ref'] | undefined>
    srLabel?: MaybeRefOrGetter<string>
    extraConfig?: FormValidationConfig<T>
  } = {}
) {
  const { t } = useI18n()

  const { records: srs, getByOpaqueRef: getSr } = useSrStore().subscribe()
  const { getPbdsForSr } = usePbdStore().subscribe()
  const { getByOpaqueRef: getHost } = useHostStore().subscribe()
  const { getByOpaqueRefs: getVbds } = useVbdStore().subscribe()
  const { getByOpaqueRefs: getVdis } = useVdiStore().subscribe()

  // A local SR is only reachable from its host
  const getSrHost = (sr: XenApiSr): XenApiHost['$ref'] | undefined =>
    sr.shared ? undefined : getPbdsForSr(sr.$ref)[0]?.host

  function getSrSelectLabel(sr: XenApiSr) {
    const gbLeft = Math.floor(Math.max(sr.physical_size - sr.physical_utilisation, 0) / 1024 ** 3)
    const srHost = getSrHost(sr)
    const location = sr.shared ? t('shared') : ((srHost && getHost(srHost)?.name_label) ?? t('unknown'))

    return `${sr.name_label} - ${t('n-gb-left', { n: gbLeft })} (${location})`
  }

  const baseConfig: FormValidationConfig<BaseVdiFormData> = {
    errors: {
      onSubmit: () => ({ sr: { required: withMessage(required, () => t('sr-required')) } }),
    },
  }

  const { useField, useFormSelect, useSelect, validate } = useValidatedForm(
    formData,
    mergeValidationConfigs(baseConfig, options.extraConfig)
  )

  const writableSrs = computed(() =>
    srs.value.filter(
      sr => sr.content_type !== 'iso' && sr.physical_size > 0 && sr.$ref !== toValue(options.excludedSrRef)
    )
  )

  const { id: srSelectId } = useFormSelect('sr', writableSrs, {
    searchable: true,
    required: true,
    option: {
      id: '$ref',
      label: sr => getSrSelectLabel(sr),
      value: '$ref',
      properties: sr => ({ icon: objectIcon('sr', getPbdsConnectionStatus(getPbdsForSr(sr.$ref))) }),
    },
  })

  const selectedSr = computed(() => (formData.sr !== undefined ? getSr(formData.sr) : undefined))

  // The host holding the VM's local disks, undefined if they are all shared or already spread across hosts
  const requiredHost = computed(() => {
    const vm = toValue(options.vm)

    if (vm === undefined) {
      return undefined
    }

    const hosts = new Set(
      getVdis(getDiskVdiRefs(getVbds(vm.VBDs)))
        .map(vdi => getSr(vdi.SR))
        .filter(sr => sr !== undefined && !sr.shared)
        .map(sr => getSrHost(sr!))
    )

    return hosts.size === 1 ? [...hosts][0] : undefined
  })

  const srWarning = computed<InputWrapperMessage | undefined>(() => {
    const sr = selectedSr.value

    if (sr === undefined || sr.shared || requiredHost.value === undefined || getSrHost(sr) === requiredHost.value) {
      return undefined
    }

    return { content: t('warning:vdi-sr'), accent: 'warning' }
  })

  return {
    useField,
    useFormSelect,
    useSelect,
    validate,
    selectedSr,
    getSrHost,
    srWarning,
    srSelectBindings: useSelect(srSelectId, () => ({ label: toValue(options.srLabel) ?? t('storage-repository') })),
  }
}
