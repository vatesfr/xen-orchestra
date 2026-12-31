import type { FrontXoHost } from '@/modules/host/remote-resources/use-xo-host-collection.ts'
import type { FrontXoPool } from '@/modules/pool/remote-resources/use-xo-pool-collection.ts'
import type { FrontXoServer } from '@/modules/server/remote-resources/use-xo-server-collection.ts'
import type { FrontXoSr } from '@/modules/storage-repository/remote-resources/use-xo-sr-collection.ts'
import { useXoTaskNameResolver } from '@/modules/task/composables/xo-task-name-resolver.composable.ts'
import type { FrontXoVm } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import { createHost } from '@/test/create-host.ts'
import { createPool } from '@/test/create-pool.ts'
import { createServer } from '@/test/create-server.ts'
import { createSr } from '@/test/create-sr.ts'
import { createVm } from '@/test/create-vm.ts'
import { mockXoCollections, xoCollectionsMock } from '@/test/mock-xo-collections.ts'
import { mockXoServerCollection, serverCollectionMock } from '@/test/mock-xo-server-collection.ts'
import { mockXoVmCollection, vmCollectionMock } from '@/test/mock-xo-vm-collection.ts'
import { mountComposableWithI18n } from '@/test/mount-composable.ts'
import { objectIcon } from '@core/icons'
import { HOST_POWER_STATE, VM_POWER_STATE } from '@vates/types'

const VM_ID = '11111111-1111-1111-1111-111111111111'
const HOST_ID = '22222222-2222-2222-2222-222222222222'
const POOL_ID = '33333333-3333-3333-3333-333333333333'
const SR_ID = '44444444-4444-4444-4444-444444444444'
const UNKNOWN_ID = '55555555-5555-5555-5555-555555555555'
const SERVER_ID = '66666666-6666-6666-6666-666666666666'

const VM_LINK = {
  text: 'My VM',
  icon: objectIcon('vm', 'running'),
  to: { name: '/vm/[id]/dashboard', params: { id: VM_ID } },
}
const HOST_LINK = {
  text: 'My host',
  icon: objectIcon('host', 'running'),
  to: { name: '/host/[id]/dashboard', params: { id: HOST_ID } },
}
const POOL_LINK = {
  text: 'My pool',
  icon: 'object:pool',
  to: { name: '/pool/[id]/dashboard', params: { id: POOL_ID } },
}
const SR_LINK = { text: 'My SR', icon: 'object:sr', to: { name: '/sr/[id]/general', params: { id: SR_ID } } }

mockXoVmCollection()

mockXoCollections('host', 'pool', 'sr')

mockXoServerCollection()

beforeEach(() => {
  vmCollectionMock.reset()
  xoCollectionsMock.reset()
  serverCollectionMock.reset()

  vmCollectionMock.vms.value = [createVm({ id: VM_ID as FrontXoVm['id'], name_label: 'My VM' })]
  xoCollectionsMock.hosts.value = [createHost({ id: HOST_ID as FrontXoHost['id'], name_label: 'My host' })]
  xoCollectionsMock.pools.value = [createPool({ id: POOL_ID as FrontXoPool['id'], name_label: 'My pool' })]
  xoCollectionsMock.srs.value = [createSr({ id: SR_ID as FrontXoSr['id'], name_label: 'My SR' })]
})

function mountResolver() {
  return mountComposableWithI18n(() => useXoTaskNameResolver())
}

describe('resolveTaskName', () => {
  it('returns nothing for a task without a name', () => {
    expect(mountResolver().resolveTaskName({ objectId: VM_ID })).toEqual({})
  })

  it('returns nothing for a task without an object nor a UUID in its name', () => {
    expect(mountResolver().resolveTaskName({ name: 'XO user authentication' })).toEqual({})
  })

  it('links the objects whose UUID is in the name', () => {
    expect(mountResolver().resolveTaskName({ name: `migrate ${VM_ID} to ${HOST_ID}` })).toEqual({
      nameParts: [{ text: 'migrate ' }, VM_LINK, { text: ' to ' }, HOST_LINK],
    })
  })

  it('leaves an unknown UUID of the name as it is', () => {
    expect(mountResolver().resolveTaskName({ name: `migrate ${VM_ID} to ${UNKNOWN_ID}` })).toEqual({
      nameParts: [{ text: 'migrate ' }, VM_LINK, { text: ` to ${UNKNOWN_ID}` }],
    })
  })

  it('returns the object of the task apart from its name', () => {
    expect(mountResolver().resolveTaskName({ name: 'REST API: action', objectId: VM_ID })).toEqual({ object: VM_LINK })
  })

  it('returns the object of the id of a backup task', () => {
    expect(mountResolver().resolveTaskName({ name: 'backup VM', type: 'VM', id: VM_ID })).toEqual({ object: VM_LINK })
  })

  it('returns both the objects linked in the name and the object of the task', () => {
    expect(mountResolver().resolveTaskName({ name: `export ${SR_ID}`, objectId: VM_ID })).toEqual({
      nameParts: [{ text: 'export ' }, SR_LINK],
      object: VM_LINK,
    })
  })

  it('returns no object when the object of the task is already in the name', () => {
    expect(mountResolver().resolveTaskName({ name: `reboot ${HOST_ID}`, objectId: HOST_ID })).toEqual({
      nameParts: [{ text: 'reboot ' }, HOST_LINK],
    })
  })
})

describe('resolveTaskObject', () => {
  it.each([
    ['VM', VM_ID, VM_LINK],
    ['host', HOST_ID, HOST_LINK],
    ['pool', POOL_ID, POOL_LINK],
    ['SR', SR_ID, SR_LINK],
  ])('returns a link to the %s of objectId, with the icon of its type', (_, objectId, link) => {
    expect(mountResolver().resolveTaskObject({ objectId })).toEqual(link)
  })

  it('shows the power state of the VM in its icon', () => {
    vmCollectionMock.vms.value = [
      createVm({ id: VM_ID as FrontXoVm['id'], name_label: 'My VM', power_state: VM_POWER_STATE.HALTED }),
    ]

    expect(mountResolver().resolveTaskObject({ objectId: VM_ID })?.icon).toBe(objectIcon('vm', 'halted'))
  })

  it('shows the state of the host in its icon', () => {
    xoCollectionsMock.hosts.value = [
      createHost({ id: HOST_ID as FrontXoHost['id'], name_label: 'My host', power_state: HOST_POWER_STATE.HALTED }),
    ]

    expect(mountResolver().resolveTaskObject({ objectId: HOST_ID })?.icon).toBe(objectIcon('host', 'halted'))
  })

  it('returns the label of a connected server, linked to its pool', () => {
    serverCollectionMock.servers.value = [
      createServer({ id: SERVER_ID as FrontXoServer['id'], label: 'My server', poolId: POOL_ID as FrontXoPool['id'] }),
    ]

    expect(mountResolver().resolveTaskObject({ objectId: SERVER_ID })).toEqual({
      text: 'My server',
      icon: 'object:pool',
      to: { name: '/pool/[id]/dashboard', params: { id: POOL_ID } },
    })
  })

  it('returns the label of a disconnected server without a link', () => {
    serverCollectionMock.servers.value = [
      createServer({ id: SERVER_ID as FrontXoServer['id'], label: 'My server', poolId: undefined }),
    ]

    expect(mountResolver().resolveTaskObject({ objectId: SERVER_ID })).toEqual({
      text: 'My server',
      icon: 'object:pool',
    })
  })

  it('uses the address of a server without a label', () => {
    serverCollectionMock.servers.value = [
      createServer({ id: SERVER_ID as FrontXoServer['id'], label: undefined, host: '192.168.1.10', poolId: undefined }),
    ]

    expect(mountResolver().resolveTaskObject({ objectId: SERVER_ID })).toEqual({
      text: '192.168.1.10',
      icon: 'object:pool',
    })
  })

  it('returns a link to the VM of the id of a backup task', () => {
    expect(mountResolver().resolveTaskObject({ type: 'VM', id: VM_ID })).toEqual(VM_LINK)
  })

  it.each([
    ['VM', 'object:vm'],
    ['SR', 'object:sr'],
  ])('returns the name saved in a backup task, without a link, for an unknown %s', (type, icon) => {
    expect(mountResolver().resolveTaskObject({ type, id: UNKNOWN_ID, name_label: 'Deleted object' })).toEqual({
      text: 'Deleted object',
      icon,
    })
  })

  it('returns the pool name saved in the task, without a link, for an unknown pool', () => {
    expect(mountResolver().resolveTaskObject({ objectId: UNKNOWN_ID, poolName: 'Saved pool' })).toEqual({
      text: 'Saved pool',
      icon: 'object:pool',
    })
  })

  it('returns Unknown, with the unknown icon of its type, for an object not found', () => {
    const { resolveTaskObject, t } = mountResolver()

    expect(resolveTaskObject({ objectId: UNKNOWN_ID, objectType: 'VM' })).toEqual({
      text: t('unknown'),
      icon: objectIcon('vm', 'unknown'),
      isUnknown: true,
    })
  })

  it('returns undefined for an object not found whose type is not given', () => {
    expect(mountResolver().resolveTaskObject({ objectId: UNKNOWN_ID })).toBeUndefined()
  })

  it('returns undefined for a task giving the type of its object without its id', () => {
    expect(mountResolver().resolveTaskObject({ objectType: 'VM' })).toBeUndefined()
  })

  it('returns undefined for a task without an object', () => {
    expect(mountResolver().resolveTaskObject({ name: 'XO user authentication' })).toBeUndefined()
  })
})
