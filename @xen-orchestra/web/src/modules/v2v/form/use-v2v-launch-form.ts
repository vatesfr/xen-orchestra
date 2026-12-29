import type { V2vLaunchSettings } from '@/modules/v2v/types/v2v-launch.type.ts'
import { integer, outOfRange, required } from '@core/packages/form-validation'
import { useValidatedForm } from '@core/packages/validated-form'
import { V2V_PLATFORM } from '@vates/types'
import { computed, type MaybeRefOrGetter, reactive, toValue } from 'vue'
import { useI18n } from 'vue-i18n'

// The bounds the back end accepts
const MIN_CONCURRENCY = 1

const MAX_CONCURRENCY = 8

// The number input of the concurrency can be cleared
export type V2vLaunchFormData = Omit<V2vLaunchSettings, 'concurrency'> & {
  concurrency: V2vLaunchSettings['concurrency'] | undefined
}

export type V2vLaunchForm = ReturnType<typeof useV2vLaunchForm>

// The platform of the connected source: Hyper-V stops its VMs another way, and cannot dock them yet
export function useV2vLaunchForm(platform: MaybeRefOrGetter<V2V_PLATFORM | undefined>) {
  const { t } = useI18n()

  const isHyperv = computed(() => toValue(platform) === V2V_PLATFORM.HYPERV)

  // The import refuses to dock the guest of a Hyper-V VM
  const isDockingSupported = computed(() => !isHyperv.value)

  const formData = reactive<V2vLaunchFormData>({
    stopSource: true,
    docking: false,
    startVm: false,
    stopOnError: true,
    concurrency: 2,
  })

  const { useField, validate } = useValidatedForm(formData, {
    errors: {
      onSubmit: () => ({
        concurrency: { required },
      }),
      onBlur: () => ({
        concurrency: { integer, outOfRange: outOfRange(MIN_CONCURRENCY, MAX_CONCURRENCY) },
      }),
    },
  })

  return {
    formData,
    validate,
    isDockingSupported,
    stopSourceCheckboxBindings: useField('stopSource', () => ({
      label: t('v2v:stop-source-vm'),
      info: isHyperv.value ? t('v2v:hyperv:stop-source-vm-info') : t('v2v:stop-source-vm-info'),
    })),
    dockingCheckboxBindings: useField('docking', () => ({
      label: t('v2v:docking-vm'),
      info: isDockingSupported.value ? t('v2v:docking-vm-info') : undefined,
      disabled: !isDockingSupported.value,
      disabledReason: isDockingSupported.value ? undefined : t('v2v:hyperv:docking-not-supported'),
    })),
    startVmCheckboxBindings: useField('startVm', () => ({
      label: t('v2v:start-vm-on-xcp-ng'),
      info: t('v2v:start-vm-on-xcp-ng-info'),
    })),
    stopOnErrorCheckboxBindings: useField('stopOnError', () => ({
      label: t('stop-on-error'),
      info: t('v2v:stop-on-error-info'),
    })),
    concurrencyInputBindings: useField('concurrency', () => ({ label: t('concurrent-vms'), required: true })),
  }
}
