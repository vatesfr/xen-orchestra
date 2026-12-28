import type { FrontXoPool } from '@/modules/pool/remote-resources/use-xo-pool-collection.ts'
import {
  useVmRemovalRedirect,
  VM_REMOVAL_REDIRECT_DELAY,
} from '@/modules/vm/composables/use-vm-removal-redirect.composable.ts'
import type { FrontXoVm } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import { createPool } from '@/test/create-pool.ts'
import { createServer } from '@/test/create-server.ts'
import { createVm } from '@/test/create-vm.ts'
import { createRouterOnPage } from '@/test/detached-selection-job.ts'
import { mockXoCollections, xoCollectionsMock } from '@/test/mock-xo-collections.ts'
import { mockXoServerCollection, serverCollectionMock } from '@/test/mock-xo-server-collection.ts'
import { mountComposable } from '@/test/mount-composable.ts'
import { nextTick, ref } from 'vue'

mockXoCollections('pool')

mockXoServerCollection()

const POOL = createPool({ id: 'pool-1' as FrontXoPool['id'] })

const VM = createVm({
  id: 'vm-1' as FrontXoVm['id'],
  $container: 'host-1' as FrontXoVm['$container'],
  $pool: POOL.id,
})

const VM_PAGE_PATH = '/vm/vm-1/dashboard'

beforeEach(() => {
  vi.useFakeTimers()
  xoCollectionsMock.reset()
  serverCollectionMock.reset()
  xoCollectionsMock.pools.value = [POOL]
  serverCollectionMock.servers.value = [createServer({ poolId: POOL.id, status: 'connected' })]
})

afterEach(() => {
  vi.useRealTimers()
})

async function mountOnVmPage() {
  const router = await createRouterOnPage('/vm/[id]/dashboard', VM.id)

  const vm = ref<FrontXoVm | undefined>(VM)

  mountComposable(
    () => {
      useVmRemovalRedirect(vm)

      return {}
    },
    { router }
  )

  async function removeVm() {
    vm.value = undefined
    await nextTick()
  }

  return { router, vm, removeVm }
}

it('redirects to the VMs of its host once the VM is gone for the delay', async () => {
  const { router, removeVm } = await mountOnVmPage()

  await removeVm()
  await vi.advanceTimersByTimeAsync(VM_REMOVAL_REDIRECT_DELAY)

  expect(router.currentRoute.value.path).toBe('/host/host-1/vms')
})

it('stays on the page until the delay is over', async () => {
  const { router, removeVm } = await mountOnVmPage()

  await removeVm()
  await vi.advanceTimersByTimeAsync(VM_REMOVAL_REDIRECT_DELAY - 1)

  expect(router.currentRoute.value.path).toBe(VM_PAGE_PATH)
})

it('stays on the page when the VM comes back during the delay', async () => {
  const { router, vm, removeVm } = await mountOnVmPage()

  await removeVm()
  await vi.advanceTimersByTimeAsync(VM_REMOVAL_REDIRECT_DELAY / 2)
  vm.value = VM
  await vi.advanceTimersByTimeAsync(VM_REMOVAL_REDIRECT_DELAY)

  expect(router.currentRoute.value.path).toBe(VM_PAGE_PATH)
})

it('stays on the page when the server of its pool is disconnecting', async () => {
  const { router, removeVm } = await mountOnVmPage()

  serverCollectionMock.servers.value = [createServer({ poolId: POOL.id, status: 'disconnecting' })]
  await removeVm()
  await vi.advanceTimersByTimeAsync(VM_REMOVAL_REDIRECT_DELAY)

  expect(router.currentRoute.value.path).toBe(VM_PAGE_PATH)
})

it('stays on the page when its pool goes away during the delay', async () => {
  const { router, removeVm } = await mountOnVmPage()

  await removeVm()
  await vi.advanceTimersByTimeAsync(VM_REMOVAL_REDIRECT_DELAY / 2)
  xoCollectionsMock.pools.value = []
  await vi.advanceTimersByTimeAsync(VM_REMOVAL_REDIRECT_DELAY)

  expect(router.currentRoute.value.path).toBe(VM_PAGE_PATH)
})

it('stays on the page of another VM opened during the delay', async () => {
  const { router, removeVm } = await mountOnVmPage()

  await removeVm()
  await router.push('/vm/vm-2/dashboard')
  await vi.advanceTimersByTimeAsync(VM_REMOVAL_REDIRECT_DELAY)

  expect(router.currentRoute.value.path).toBe('/vm/vm-2/dashboard')
})
