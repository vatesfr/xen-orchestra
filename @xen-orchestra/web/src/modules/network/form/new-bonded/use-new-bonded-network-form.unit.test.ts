import { useNewBondedNetworkForm } from '@/modules/network/form/new-bonded/use-new-bonded-network-form.ts'
import { createPool } from '@/test/create-pool.ts'
import { mockXoCollections, xoCollectionsMock } from '@/test/mock-xo-collections.ts'
import { mountComposableWithI18n } from '@/test/mount-composable.ts'
import { toDangerMessage } from '@core/utils/input-wrapper-message.util.ts'

mockXoCollections('pool', 'pif', 'network')

beforeEach(() => {
  xoCollectionsMock.reset()
})

function mountNewBondedNetworkForm() {
  return mountComposableWithI18n(() => useNewBondedNetworkForm(createPool().id))
}

describe('interfaceSelectBindings', () => {
  it('reports missing interfaces on submit', async () => {
    const result = mountNewBondedNetworkForm()

    await result.validateAndBuildPayload()

    expect(result.interfaceSelectBindings.error).toEqual(toDangerMessage(result.t('at-least-one-interface-required')))
  })
})

describe('bondModeSelectBindings', () => {
  it('reports a missing bond mode on submit', async () => {
    const result = mountNewBondedNetworkForm()

    await result.validateAndBuildPayload()

    expect(result.bondModeSelectBindings.error).toEqual(toDangerMessage(result.t('bond-mode-required')))
  })
})
