import {
  type BaseTrafficRuleFormData,
  useTrafficRuleFormBase,
} from '@/modules/traffic-rules/form/use-traffic-rule-form-base.ts'
import { mountComposableWithI18n } from '@/test/mount-composable.ts'
import { toDangerMessage } from '@core/utils/input-wrapper-message.util.ts'
import { flushPromises } from '@vue/test-utils'
import { reactive } from 'vue'

function mountTrafficRuleFormBase(initialData: Partial<BaseTrafficRuleFormData> = {}) {
  return mountComposableWithI18n(() => {
    const formData = reactive<BaseTrafficRuleFormData>({
      allow: true,
      direction: 'from',
      protocol: 'TCP',
      port: 80,
      ipRange: '10.0.0.1',
      ...initialData,
    })

    return useTrafficRuleFormBase(formData)
  })
}

describe('validate', () => {
  it('passes with a port and an IP range', async () => {
    await expect(mountTrafficRuleFormBase().validate()).resolves.toBe(true)
  })

  it('reports a missing port', async () => {
    const result = mountTrafficRuleFormBase({ port: undefined })

    await expect(result.validate()).resolves.toBe(false)
    expect(result.portInputBindings.error).toEqual(toDangerMessage(result.t('port-required')))
  })

  it.each([NaN, 80.5])('blocks on port %d, which is not an integer', async port => {
    const result = mountTrafficRuleFormBase({ port })

    await expect(result.validate()).resolves.toBe(false)
  })

  it('ignores an invalid port when the protocol has no port', async () => {
    const result = mountTrafficRuleFormBase({ protocol: 'ICMP', port: NaN })

    await expect(result.validate()).resolves.toBe(true)
  })
})

describe('portInputBindings', () => {
  it('reports only the integer error on blur when the port is not a number', async () => {
    const result = mountTrafficRuleFormBase({ port: NaN })

    result.portInputBindings.onBlur()
    await flushPromises()

    expect(result.portInputBindings.error).toEqual(toDangerMessage(result.t('form:error:integer')))
    expect(result.portInputBindings.warning).toBeUndefined()
  })
})
