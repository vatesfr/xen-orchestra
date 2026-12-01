import { useNewNetworkForm } from '@/modules/network/form/new/use-new-network-form.ts'
import { createPool } from '@/test/create-pool.ts'
import { dangerMessage } from '@/test/form-messages.ts'
import { mockXoCollections, xoCollectionsMock } from '@/test/mock-xo-collections.ts'
import { mountComposableWithI18n } from '@/test/mount-composable.ts'
import { flushPromises } from '@vue/test-utils'

const POOL = createPool()

mockXoCollections('pool', 'pif', 'network')

beforeEach(() => {
  xoCollectionsMock.reset()
  xoCollectionsMock.pools.value = [POOL]
})

const VLAN_RANGE = { min: 0, max: 4094 }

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

    expect(result.vlanInputBindings.error).toEqual(dangerMessage(result.t('vlan-required')))
  })

  it('accepts VLAN 0', async () => {
    const result = mountNewNetworkForm()

    result.vlanInputBindings['onUpdate:modelValue'](0)
    await result.validateAndBuildPayload()

    expect(result.vlanInputBindings.error).toBeUndefined()
  })

  it('warns when the VLAN is out of range', async () => {
    const result = mountNewNetworkForm()

    await blurVlan(result, VLAN_RANGE.max + 1)

    expect(result.vlanInputBindings.warning).toEqual({
      content: result.t('network-create:warning:vlan-out-of-range', VLAN_RANGE),
      accent: 'warning',
    })
  })

  it('does not warn for a VLAN within range', async () => {
    const result = mountNewNetworkForm()

    await blurVlan(result, VLAN_RANGE.max)

    expect(result.vlanInputBindings.warning).toBeUndefined()
  })

  it('reports a non-integer VLAN on blur', async () => {
    const result = mountNewNetworkForm()

    await blurVlan(result, 10.5)

    expect(result.vlanInputBindings.error).toEqual(dangerMessage(result.t('form:error:integer')))
  })

  it('does not report an integer VLAN on blur', async () => {
    const result = mountNewNetworkForm()

    await blurVlan(result, 10)

    expect(result.vlanInputBindings.error).toBeUndefined()
  })
})

describe('interfaceSelectBindings', () => {
  it('reports a missing interface on submit', async () => {
    const result = mountNewNetworkForm()

    await result.validateAndBuildPayload()

    expect(result.interfaceSelectBindings.error).toEqual(dangerMessage(result.t('interface-required')))
  })
})
