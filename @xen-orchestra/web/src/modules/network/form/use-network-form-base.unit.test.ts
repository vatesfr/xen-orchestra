import {
  type BaseNetworkFormData,
  useMtuOutOfRangeWarning,
  useNetworkFormBase,
} from '@/modules/network/form/use-network-form-base.ts'
import type { FrontXoPool } from '@/modules/pool/remote-resources/use-xo-pool-collection.ts'
import { createPool, UNKNOWN_POOL_ID } from '@/test/create-pool.ts'
import { dangerMessage } from '@/test/form-messages.ts'
import { mockXoCollections, xoCollectionsMock } from '@/test/mock-xo-collections.ts'
import { mountComposableWithI18n } from '@/test/mount-composable.ts'
import { flushPromises } from '@vue/test-utils'
import { reactive } from 'vue'

const POOL = createPool()

const MTU_RANGE = { min: 1280, max: 9000 }

mockXoCollections('pool')

beforeEach(() => {
  xoCollectionsMock.reset()
  xoCollectionsMock.pools.value = [POOL]
})

function mountNetworkFormBase(
  poolId: FrontXoPool['id'] | undefined = POOL.id,
  initialData: Partial<BaseNetworkFormData> = {},
  { withMtuWarning = false } = {}
) {
  return mountComposableWithI18n(() => {
    const formData = reactive<BaseNetworkFormData>({
      pool: undefined,
      name: '',
      description: '',
      mtu: undefined,
      nbd: 'none',
      ...initialData,
    })

    // Same warning config as the network and bonded network forms
    const mtuOutOfRange = useMtuOutOfRangeWarning()

    return useNetworkFormBase(
      poolId,
      formData,
      withMtuWarning ? { warnings: { onBlur: () => ({ mtu: { outOfRange: mtuOutOfRange } }) } } : undefined
    )
  })
}

describe('validate', () => {
  it('reports a missing name', async () => {
    const result = mountNetworkFormBase(POOL.id, { name: '' })

    await expect(result.validate()).resolves.toBe(false)
    expect(result.nameInputBindings.error).toEqual(dangerMessage(result.t('name-required')))
  })

  it('reports a missing pool when the given pool is unknown', async () => {
    const result = mountNetworkFormBase(UNKNOWN_POOL_ID, { name: 'Network' })

    await expect(result.validate()).resolves.toBe(false)
    expect(result.poolSelectBindings.error).toEqual(dangerMessage(result.t('pool-required')))
  })

  it('passes with a pool and a name', async () => {
    const result = mountNetworkFormBase(POOL.id, { name: 'Network' })

    await expect(result.validate()).resolves.toBe(true)
  })

  it('does not block on an out-of-range MTU', async () => {
    const result = mountNetworkFormBase(POOL.id, { name: 'Network', mtu: 100 })

    await expect(result.validate()).resolves.toBe(true)
  })

  it('blocks on a non-integer MTU', async () => {
    const result = mountNetworkFormBase(POOL.id, { name: 'Network', mtu: 1500.5 })

    await expect(result.validate()).resolves.toBe(false)
  })
})

describe('mtuInputBindings', () => {
  it('warns when the MTU is out of range', async () => {
    const result = mountNetworkFormBase(POOL.id, { mtu: 100 }, { withMtuWarning: true })

    result.mtuInputBindings.onBlur()
    await flushPromises()

    expect(result.mtuInputBindings.warning).toEqual({
      content: result.t('network-create:warning:mtu-out-of-range', MTU_RANGE),
      accent: 'warning',
    })
  })

  it('does not warn about an out-of-range MTU by itself', async () => {
    const result = mountNetworkFormBase(POOL.id, { mtu: 100 })

    result.mtuInputBindings.onBlur()
    await flushPromises()

    expect(result.mtuInputBindings.warning).toBeUndefined()
  })

  it('does not warn for an MTU within range', async () => {
    const result = mountNetworkFormBase(POOL.id, { mtu: MTU_RANGE.max }, { withMtuWarning: true })

    result.mtuInputBindings.onBlur()
    await flushPromises()

    expect(result.mtuInputBindings.warning).toBeUndefined()
  })

  it('does not warn when the MTU is left empty', async () => {
    const result = mountNetworkFormBase(POOL.id, { mtu: undefined }, { withMtuWarning: true })

    result.mtuInputBindings.onBlur()
    await flushPromises()

    expect(result.mtuInputBindings.warning).toBeUndefined()
  })

  it('reports a non-integer MTU on blur', async () => {
    const result = mountNetworkFormBase(POOL.id, { mtu: 1500.5 })

    result.mtuInputBindings.onBlur()
    await flushPromises()

    expect(result.mtuInputBindings.error).toEqual(dangerMessage(result.t('form:error:integer')))
  })

  it('does not report an integer MTU on blur', async () => {
    const result = mountNetworkFormBase(POOL.id, { mtu: 1500 })

    result.mtuInputBindings.onBlur()
    await flushPromises()

    expect(result.mtuInputBindings.error).toBeUndefined()
  })
})

describe('hasWarningsOnly', () => {
  it('is false while no warning is displayed', () => {
    const result = mountNetworkFormBase(POOL.id, { name: 'Network', mtu: 100 }, { withMtuWarning: true })

    expect(result.hasWarningsOnly).toBe(false)
  })

  it('is true when a warning is displayed without any error', async () => {
    const result = mountNetworkFormBase(POOL.id, { name: 'Network', mtu: 100 }, { withMtuWarning: true })

    result.mtuInputBindings.onBlur()
    await flushPromises()

    expect(result.hasWarningsOnly).toBe(true)
  })

  it('is false when an error is displayed along with the warning', async () => {
    const result = mountNetworkFormBase(POOL.id, { name: '', mtu: 100 }, { withMtuWarning: true })

    await result.validate()
    await flushPromises()

    expect(result.hasWarningsOnly).toBe(false)
  })
})

describe('buildBasePayload', () => {
  it('sends only the pool and the name when the optional fields are empty', () => {
    const result = mountNetworkFormBase(POOL.id, { name: 'Network' })

    expect(result.buildBasePayload()).toEqual({ poolId: POOL.id, name: 'Network' })
  })

  it('adds the description, MTU and NBD when set', () => {
    const result = mountNetworkFormBase(POOL.id, {
      name: 'Network',
      description: 'Storage traffic',
      mtu: 9000,
      nbd: 'nbd',
    })

    expect(result.buildBasePayload()).toEqual({
      poolId: POOL.id,
      name: 'Network',
      description: 'Storage traffic',
      mtu: 9000,
      nbd: true,
    })
  })

  it('builds no payload when the given pool is unknown', () => {
    const result = mountNetworkFormBase(UNKNOWN_POOL_ID, { name: 'Network' })

    expect(result.buildBasePayload()).toBeUndefined()
  })
})
