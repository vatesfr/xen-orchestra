import { useNewNetworkForm } from '@/modules/network/form/new/use-new-network-form.ts'
import { createPool } from '@/test/create-pool.ts'
import { mockXoCollections, xoCollectionsMock } from '@/test/mock-xo-collections.ts'
import { mountComposableWithI18n } from '@/test/mount-composable.ts'
import { toDangerMessage } from '@core/utils/input-wrapper-message.util.ts'
import { VLAN_RANGE } from '@core/utils/network.utils.ts'
import { flushPromises } from '@vue/test-utils'

const POOL = createPool()

mockXoCollections('pool', 'pif', 'network')

beforeEach(() => {
  xoCollectionsMock.reset()
  xoCollectionsMock.pools.value = [POOL]
})

function mountNewNetworkForm() {
  return mountComposableWithI18n(() => useNewNetworkForm(POOL.id))
}

type NewNetworkForm = ReturnType<typeof mountNewNetworkForm>

async function blurVlan(form: NewNetworkForm, vlan: number) {
  form.vlanInputBindings['onUpdate:modelValue'](vlan)
  form.vlanInputBindings.onBlur()
  await flushPromises()
}

describe('vlanInputBindings', () => {
  it('marks the VLAN as required', () => {
    const result = mountNewNetworkForm()

    expect(result.vlanInputBindings.required).toBe(true)
  })

  it('reports a missing VLAN on submit', async () => {
    const result = mountNewNetworkForm()

    await result.validateAndBuildPayload()

    expect(result.vlanInputBindings.error).toEqual(toDangerMessage(result.t('vlan-required')))
  })

  it('accepts VLAN 0', async () => {
    const result = mountNewNetworkForm()

    result.vlanInputBindings['onUpdate:modelValue'](0)
    await result.validateAndBuildPayload()

    expect(result.vlanInputBindings.error).toBeUndefined()
  })

  it.each([VLAN_RANGE.min - 1, VLAN_RANGE.max + 1])('reports VLAN %i as out of range on blur', async vlan => {
    const result = mountNewNetworkForm()

    await blurVlan(result, vlan)

    expect(result.vlanInputBindings.error).toEqual(
      toDangerMessage(result.t('network-create:error:vlan-out-of-range', VLAN_RANGE))
    )
  })

  it.each([VLAN_RANGE.min, VLAN_RANGE.max])('accepts VLAN %i on blur', async vlan => {
    const result = mountNewNetworkForm()

    await blurVlan(result, vlan)

    expect(result.vlanInputBindings.error).toBeUndefined()
  })

  it('reports a non-integer VLAN on blur', async () => {
    const result = mountNewNetworkForm()

    await blurVlan(result, 10.5)

    expect(result.vlanInputBindings.error).toEqual(toDangerMessage(result.t('form:error:integer')))
  })
})

describe('interfaceSelectBindings', () => {
  it('reports a missing interface on submit', async () => {
    const result = mountNewNetworkForm()

    await result.validateAndBuildPayload()

    expect(result.interfaceSelectBindings.error).toEqual(toDangerMessage(result.t('interface-required')))
  })
})
