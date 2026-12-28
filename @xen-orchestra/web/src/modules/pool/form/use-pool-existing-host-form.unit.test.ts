import type { FrontXoHost } from '@/modules/host/remote-resources/use-xo-host-collection.ts'
import { usePoolExistingHostForm } from '@/modules/pool/form/use-pool-existing-host-form.ts'
import type { FrontXoPool } from '@/modules/pool/remote-resources/use-xo-pool-collection.ts'
import type { FrontXoServer } from '@/modules/server/remote-resources/use-xo-server-collection.ts'
import FormSelect from '@/shared/components/form/FormSelect.vue'
import { createHost } from '@/test/create-host.ts'
import { createPrivilege } from '@/test/create-privilege.ts'
import { createServer } from '@/test/create-server.ts'
import { mockXoCollections, xoCollectionsMock } from '@/test/mock-xo-collections.ts'
import { currentUserMock } from '@/test/mock-xo-current-user.ts'
import { mockXoServerCollection, serverCollectionMock } from '@/test/mock-xo-server-collection.ts'
import { mountComposableUnderSetup, mountWithSetupResult } from '@/test/mount-with-setup.ts'
import { injectOrThrow } from '@core-test/inject-or-throw.ts'
import { chooseSelectOption, findSelectOptionLabels, openSelect } from '@core-test/select.ts'
import { h } from 'vue'

mockXoCollections('host')

mockXoServerCollection()

beforeEach(() => {
  xoCollectionsMock.reset()
  serverCollectionMock.reset()
})

const POOL_ID = 'pool-1' as FrontXoPool['id']

const poolHost = createHost({ id: 'pool-host' as FrontXoHost['id'], name_label: 'Pool host', $pool: POOL_ID })

const standaloneHost = createHost({
  id: 'standalone-host' as FrontXoHost['id'],
  name_label: 'Standalone host',
  $pool: 'pool-2' as FrontXoPool['id'],
})

const otherStandaloneHost = createHost({
  id: 'other-standalone-host' as FrontXoHost['id'],
  name_label: 'Other standalone host',
  $pool: 'pool-4' as FrontXoPool['id'],
})

const firstClusteredHost = createHost({
  id: 'clustered-host-1' as FrontXoHost['id'],
  name_label: 'Clustered host 1',
  $pool: 'pool-3' as FrontXoPool['id'],
})

const secondClusteredHost = createHost({
  id: 'clustered-host-2' as FrontXoHost['id'],
  name_label: 'Clustered host 2',
  $pool: 'pool-3' as FrontXoPool['id'],
})

function mountPoolExistingHostForm() {
  const { wrapper, result: form } = mountWithSetupResult(() => {
    const form = usePoolExistingHostForm(POOL_ID)

    return { result: form, render: () => h(FormSelect, form.hostSelectBindings.value) }
  })

  return { wrapper, form }
}

function mountHostSelect() {
  const { result } = mountComposableUnderSetup(
    () => usePoolExistingHostForm(POOL_ID),
    ({ hostSelectBindings }) => ({ hostSelect: injectOrThrow(hostSelectBindings.value.id) })
  )

  return result.hostSelect
}

describe('host options', () => {
  it('only offers the hosts alone in another pool', async () => {
    xoCollectionsMock.hosts.value = [poolHost, standaloneHost, firstClusteredHost, secondClusteredHost]
    const { wrapper } = mountPoolExistingHostForm()

    await openSelect(wrapper)

    expect(findSelectOptionLabels(wrapper)).toEqual([standaloneHost.name_label])
  })

  it('restricts the hosts the user is not allowed to make join a pool', () => {
    xoCollectionsMock.hosts.value = [standaloneHost, otherStandaloneHost]
    serverCollectionMock.servers.value = [
      createServer({ id: 'server-2' as FrontXoServer['id'], poolId: standaloneHost.$pool }),
      createServer({ id: 'server-4' as FrontXoServer['id'], poolId: otherStandaloneHost.$pool }),
    ]
    currentUserMock.logInUser([
      createPrivilege({ resource: 'host', action: 'join-pool', selector: `id:${otherStandaloneHost.id}` }),
      createPrivilege({ resource: 'server', action: 'delete' }),
    ])

    const hostSelect = mountHostSelect()

    const restrictionByHostId = Object.fromEntries(
      hostSelect.allOptions.value.map(option => [option.id, option.properties.restricted])
    )

    expect(restrictionByHostId).toEqual({ [standaloneHost.id]: true, [otherStandaloneHost.id]: false })
  })
})

describe('validateAndGetHostId', () => {
  it('rejects a form without host', async () => {
    const { form } = mountPoolExistingHostForm()

    expect(await form.validateAndGetHostId()).toBeUndefined()
  })

  it('returns the picked host', async () => {
    xoCollectionsMock.hosts.value = [standaloneHost]
    const { wrapper, form } = mountPoolExistingHostForm()

    await chooseSelectOption(wrapper, standaloneHost.name_label)

    expect(await form.validateAndGetHostId()).toBe(standaloneHost.id)
  })
})
