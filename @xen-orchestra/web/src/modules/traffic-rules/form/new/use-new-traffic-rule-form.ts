import {
  type FrontXoNetwork,
  useXoNetworkCollection,
} from '@/modules/network/remote-resources/use-xo-network-collection.ts'
import { getNetworkIcon } from '@/modules/network/utils/xo-network.util.ts'
import { useXoPifCollection } from '@/modules/pif/remote-resources/use-xo-pif-collection.ts'
import { type FrontXoPool, useXoPoolCollection } from '@/modules/pool/remote-resources/use-xo-pool-collection.ts'
import { useDirectionLabels } from '@/modules/traffic-rules/composables/direction-labels.composable.ts'
import { useNewTrafficRulePriority } from '@/modules/traffic-rules/composables/use-new-traffic-rule-priority.composable.ts'
import { vmToTargetOption } from '@/modules/traffic-rules/form/target-option.util.ts'
import {
  type BaseTrafficRuleFormData,
  useTrafficRuleFormBase,
} from '@/modules/traffic-rules/form/use-traffic-rule-form-base.ts'
import type { TrafficRulePayload } from '@/modules/traffic-rules/jobs/xo-traffic-rule-create.job.ts'
import { isNetworkRuleSupported } from '@/modules/traffic-rules/utils/xo-traffic-rule.util.ts'
import { type FrontXoVif, useXoVifCollection } from '@/modules/vif/remote-resources/use-xo-vif-collection.ts'
import { useXoVmOperationLabel } from '@/modules/vm/composables/xo-vm-operation-label.composable.ts'
import { type FrontXoVm, useXoVmCollection } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import type { IconName } from '@core/icons'
import { type FormValidationConfig, required, requiredIf, withMessage } from '@core/packages/form-validation'
import { toComputed } from '@core/utils/to-computed.util.ts'
import type { TrafficRuleTargetType } from '@vates/types'
import { computed, type MaybeRefOrGetter, reactive, watch, watchEffect } from 'vue'
import { useI18n } from 'vue-i18n'

export type NewTrafficRuleFormData = BaseTrafficRuleFormData & {
  targetType: TrafficRuleTargetType
  vmId: FrontXoVm['id'] | undefined
  targetId: FrontXoNetwork['id'] | FrontXoVif['id'] | undefined
}

type TargetOption = {
  id: FrontXoVif['id'] | FrontXoNetwork['id']
  label: string
  value: FrontXoVif['id'] | FrontXoNetwork['id']
  icon: IconName
}

export function useNewTrafficRuleForm(
  rawPoolId: MaybeRefOrGetter<FrontXoPool['id'] | undefined>,
  rawVifId: MaybeRefOrGetter<FrontXoVif['id'] | undefined>
) {
  const { t } = useI18n()
  const { getVmIconTooltip } = useXoVmOperationLabel()

  const poolId = toComputed(rawPoolId)
  const vifId = toComputed(rawVifId)

  const getDirectionLabels = useDirectionLabels()

  const formData = reactive<NewTrafficRuleFormData>({
    allow: true,
    direction: 'from',
    protocol: 'TCP',
    port: undefined,
    ipRange: '',
    targetType: vifId.value ? 'VIF' : 'network',
    vmId: undefined,
    targetId: undefined,
  })

  const targetPrefix = computed(() => {
    const [, prefix] = getDirectionLabels({ type: formData.targetType, direction: formData.direction })

    return prefix
  })

  const isVifTarget = computed(() => formData.targetType === 'VIF')

  const { useGetPoolById } = useXoPoolCollection()
  const { networks, getNetworkById } = useXoNetworkCollection()
  const { getPifsByIds } = useXoPifCollection()
  const { vifs, useGetVifById } = useXoVifCollection()
  const { vmsByPool } = useXoVmCollection()

  const pool = useGetPoolById(() => poolId.value)

  const sourceVif = useGetVifById(() => vifId.value)

  const canCreateNetworkRule = computed(() => isNetworkRuleSupported(pool.value))

  const isUnsupportedNetworkTarget = computed(() => formData.targetType === 'network' && !canCreateNetworkRule.value)

  const isParentNetworkPlugged = computed(() => {
    const vif = sourceVif.value

    if (!vif) {
      return true
    }

    const parentNetwork = getNetworkById(vif.$network)

    return parentNetwork ? parentNetwork.PIFs.length > 0 : false
  })

  const targetDisabledReason = computed(() => {
    if (sourceVif.value !== undefined) {
      return t('target-set-by-selected-vif')
    }

    if (formData.targetType === 'VIF' && formData.vmId === undefined) {
      return t('select-vm-first')
    }

    return undefined
  })

  const { targetNetwork, newRulePriority, hasFreePriority } = useNewTrafficRulePriority(
    () => formData.targetType,
    () => formData.targetId,
    canCreateNetworkRule
  )

  const poolNetworks = computed(() =>
    networks.value.filter(network => network.$pool === poolId.value && network.PIFs.length > 0)
  )

  const poolVms = computed(() => (poolId.value ? (vmsByPool.value.get(poolId.value) ?? []) : []))

  const vmVifs = computed(() =>
    vifs.value.filter(vif => vif.$VM === formData.vmId).sort((vifA, vifB) => Number(vifA.device) - Number(vifB.device))
  )

  const targetOptions = computed<TargetOption[]>(() =>
    isVifTarget.value
      ? vmVifs.value.map(vif => ({
          id: vif.id,
          label: `${t('vif')}${vif.device}`,
          value: vif.id,
          icon: 'object:vif',
        }))
      : poolNetworks.value.map(network => ({
          id: network.id,
          label: network.name_label,
          value: network.id,
          icon: getNetworkIcon(getPifsByIds(network.PIFs)),
        }))
  )

  const vmOptions = computed(() =>
    poolVms.value.map(vm => {
      const hasVifs = vm.VIFs.length > 0

      return vmToTargetOption(vm, hasVifs, getVmIconTooltip(vm))
    })
  )

  const targetTypeOptions = computed(() => [
    { id: 'network', label: t('network'), value: 'network', disabled: !canCreateNetworkRule.value },
    { id: 'VIF', label: t('vif'), value: 'VIF', disabled: false },
  ])

  const extraConfig: FormValidationConfig<NewTrafficRuleFormData> = {
    errors: {
      onSubmit: () => ({
        targetId: {
          required: withMessage(required, () => (isVifTarget.value ? t('vif-required') : t('network-required'))),
          freePriority: withMessage(
            () => hasFreePriority.value,
            () => t('traffic-rules:no-free-priority', { network: targetNetwork.value?.name_label ?? '' })
          ),
        },
        vmId: {
          requiredIf: withMessage(requiredIf(isVifTarget), () => t('vm-required')),
        },
      }),
    },
  }

  const {
    validate,
    useFormSelect,
    useSelect,
    hasPort,
    allowSelectBindings,
    directionSelectBindings,
    protocolSelectBindings,
    portInputBindings,
    ipRangeInputBindings,
    buildBaseRulePayload,
  } = useTrafficRuleFormBase(formData, extraConfig)

  const { id: targetTypeSelectId } = useFormSelect('targetType', targetTypeOptions, {
    required: true,
    disabled: () => !isParentNetworkPlugged.value,
    option: {
      label: 'label',
      value: 'value',
      disabled: source => source.disabled,
    },
  })

  const { id: vmSelectId } = useFormSelect('vmId', vmOptions, {
    required: () => isVifTarget.value,
    searchable: true,
    disabled: () => sourceVif.value !== undefined,
    option: {
      label: 'label',
      value: 'value',
      disabled: source => source.disabled,
      properties: source => ({ icon: source.icon, iconTooltip: source.iconTooltip }),
    },
  })

  const { id: targetSelectId } = useFormSelect('targetId', targetOptions, {
    required: true,
    searchable: true,
    disabled: () => sourceVif.value !== undefined || (formData.targetType === 'VIF' && formData.vmId === undefined),
    option: {
      label: 'label',
      value: 'value',
      properties: source => ({ icon: source.icon }),
    },
  })

  watch(
    () => formData.targetType,
    () => {
      formData.vmId = undefined
      formData.targetId = undefined
    }
  )

  watch(
    () => formData.vmId,
    () => {
      formData.targetId = undefined
    }
  )

  watchEffect(() => {
    if (isUnsupportedNetworkTarget.value) {
      formData.targetType = 'VIF'
    }
  })

  watchEffect(() => {
    if (!sourceVif.value) {
      return
    }

    if (formData.targetType === 'VIF') {
      if (!formData.vmId) {
        formData.vmId = sourceVif.value.$VM
      }

      if (!formData.targetId) {
        formData.targetId = sourceVif.value.id
      }
    } else if (formData.targetType === 'network') {
      if (!formData.targetId) {
        formData.targetId = sourceVif.value.$network
      }
    }
  })

  async function validateAndBuildPayload(): Promise<TrafficRulePayload | undefined> {
    if (isUnsupportedNetworkTarget.value) {
      return undefined
    }

    const valid = await validate()

    if (!valid || formData.targetId === undefined) {
      return undefined
    }

    const payload: TrafficRulePayload = {
      ...buildBaseRulePayload(),
      targetType: formData.targetType,
      targetId: formData.targetId,
    }

    if (newRulePriority.value !== undefined) {
      payload.priority = newRulePriority.value
    }

    return payload
  }

  return {
    targetPrefix,
    isVifTarget,
    hasPort,
    allowSelectBindings,
    protocolSelectBindings,
    portInputBindings,
    directionSelectBindings,
    ipRangeInputBindings,
    targetTypeSelectBindings: useSelect(targetTypeSelectId, () => ({
      label: t('object'),
      disabledReason: isParentNetworkPlugged.value ? undefined : t('vif-network-has-no-physical-interface'),
    })),
    vmSelectBindings: useSelect(vmSelectId, () => ({
      label: t('from-vm'),
      disabledReason: sourceVif.value !== undefined ? t('vm-set-by-selected-vif') : undefined,
    })),
    targetSelectBindings: useSelect(targetSelectId, () => ({
      label: formData.targetType === 'network' ? t('network') : t('vif'),
      disabledReason: targetDisabledReason.value,
    })),
    validateAndBuildPayload,
  }
}
