import type { XenApiSr, XenApiVdi } from '@/libs/xen-api/xen-api.types.ts'
import { type BaseVdiFormData, useVdiFormBase } from '@/modules/vdi/form/use-vdi-form-base.ts'
import { useSrStore } from '@/stores/xen-api/sr.store.ts'
import type { InputWrapperMessage } from '@core/components/input-wrapper/VtsInputWrapper.vue'
import { toComputed } from '@core/utils/to-computed.util.ts'
import { computed, type MaybeRefOrGetter, reactive } from 'vue'
import { useI18n } from 'vue-i18n'

export function useVdiMigrateForm(rawVdi: MaybeRefOrGetter<XenApiVdi>) {
  const { t } = useI18n()

  const vdi = toComputed(rawVdi)

  const { validate, selectedSr, getSrHost, srSelectBindings } = useVdiFormBase(
    reactive<BaseVdiFormData>({ sr: undefined }),
    { excludedSrRef: () => vdi.value.SR, srLabel: () => t('destination-sr') }
  )

  const { getByOpaqueRef: getSr } = useSrStore().subscribe()

  const currentSr = computed(() => getSr(vdi.value.SR))

  const requiresForceMigrate = computed(() => {
    const sr = selectedSr.value

    if (sr === undefined || sr.shared || currentSr.value === undefined) {
      return false
    }

    return getSrHost(sr) !== getSrHost(currentSr.value)
  })

  const srWarning = computed<InputWrapperMessage | undefined>(() =>
    requiresForceMigrate.value ? { content: t('vdi-on-different-sr-warning'), accent: 'warning' } : undefined
  )

  async function validateAndGetSr(): Promise<XenApiSr | undefined> {
    return (await validate()) ? selectedSr.value : undefined
  }

  return { srSelectBindings, srWarning, requiresForceMigrate, validateAndGetSr }
}
