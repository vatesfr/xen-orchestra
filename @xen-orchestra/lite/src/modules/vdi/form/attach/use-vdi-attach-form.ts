import type { XenApiVdi, XenApiVm } from '@/libs/xen-api/xen-api.types.ts'
import type { NewVbdPayload } from '@/modules/vbd/jobs/vbd-create.job.ts'
import { type BaseVdiFormData, useVdiFormBase } from '@/modules/vdi/form/use-vdi-form-base.ts'
import { isPvVm } from '@/modules/vm/utils/vm.util.ts'
import { useVbdStore } from '@/stores/xen-api/vbd.store.ts'
import { useVdiStore } from '@/stores/xen-api/vdi.store.ts'
import { required, withMessage } from '@core/packages/form-validation'
import { toComputed } from '@core/utils/to-computed.util.ts'
import { VBD_MODE } from '@vates/types/common'
import { computed, type MaybeRefOrGetter, reactive, toRefs, watch } from 'vue'
import { useI18n } from 'vue-i18n'

type VdiAttachFormData = BaseVdiFormData & {
  vdi: XenApiVdi['$ref'] | undefined
  readOnly: boolean
  bootable: boolean
}

export function useVdiAttachForm(rawVm: MaybeRefOrGetter<XenApiVm>) {
  const { t } = useI18n()

  const vm = toComputed(rawVm)

  const formData = reactive<VdiAttachFormData>({ sr: undefined, vdi: undefined, readOnly: false, bootable: false })

  const { useFormSelect, useSelect, validate, selectedSr, srSelectBindings } = useVdiFormBase(formData, {
    extraConfig: {
      errors: { onSubmit: () => ({ vdi: { required: withMessage(required, () => t('vdi-required')) } }) },
    },
  })

  const { getByOpaqueRefs: getVdis } = useVdiStore().subscribe()
  const { getByOpaqueRefs: getVbds } = useVbdStore().subscribe()

  const attachedVdiRefs = computed(() => new Set(getVbds(vm.value.VBDs).map(vbd => vbd.VDI)))

  const availableVdis = computed(() =>
    getVdis(selectedSr.value?.VDIs ?? []).filter(vdi => !vdi.is_a_snapshot && !attachedVdiRefs.value.has(vdi.$ref))
  )

  watch(
    () => formData.sr,
    () => {
      formData.vdi = undefined
    }
  )

  const { id: vdiSelectId } = useFormSelect('vdi', availableVdis, {
    searchable: true,
    required: true,
    disabled: () => formData.sr === undefined,
    option: { id: '$ref', label: 'name_label', value: '$ref' },
  })

  const isPv = computed(() => isPvVm(vm.value))

  async function validateAndBuildPayload(): Promise<NewVbdPayload | undefined> {
    if (!(await validate()) || formData.vdi === undefined) {
      return undefined
    }

    return {
      vmRef: vm.value.$ref,
      vdiRef: formData.vdi,
      mode: formData.readOnly ? VBD_MODE.RO : VBD_MODE.RW,
      bootable: isPv.value && formData.bootable,
    }
  }

  const { readOnly, bootable } = toRefs(formData)

  return {
    srSelectBindings,
    vdiSelectBindings: useSelect(vdiSelectId, () => ({ label: t('vdi') })),
    readOnly,
    bootable,
    isPv,
    validateAndBuildPayload,
  }
}
