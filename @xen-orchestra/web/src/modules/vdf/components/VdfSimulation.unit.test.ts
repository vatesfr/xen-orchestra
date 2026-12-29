import VdfSimulation from '@/modules/vdf/components/VdfSimulation.vue'
import { emptyDocument } from '@/modules/vdf/utils/vdf-policy.util.ts'
import type { useXoVifCollection } from '@/modules/vif/remote-resources/use-xo-vif-collection.ts'
import { fetchPost } from '@/shared/utils/fetch.util.ts'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { mockXoCollections, xoCollectionsMock } from '@/test/mock-xo-collections.ts'
import { mockXoVmCollection, vmCollectionMock } from '@/test/mock-xo-vm-collection.ts'
import { mockedExport, mockModule } from '@/test/spy-on-module.ts'
import { flushPromises, mount } from '@vue/test-utils'
import { ref } from 'vue'

mockXoCollections('host', 'network')
mockXoVmCollection()
mockModule(import('@/modules/vif/remote-resources/use-xo-vif-collection.ts'), () => ({
  useXoVifCollection: (() => ({ vifs: ref([]), areVifsReady: ref(true) })) as unknown as typeof useXoVifCollection,
}))
const post = mockedExport(fetchPost)
const render = () =>
  mount(VdfSimulation, {
    props: { poolId: 'pool', document: emptyDocument(), candidate: 'one' },
    global: createGlobalTestConfig({ stubs: { VdfTraceForm: true } }),
  })
beforeEach(() => {
  xoCollectionsMock.reset()
  vmCollectionMock.reset()
})

it('only samples on demand and drops results from a superseded draft', async () => {
  const pending = Promise.withResolvers<unknown>()
  post.mockReturnValueOnce(pending.promise)
  const wrapper = render()
  expect(post).not.toHaveBeenCalled()
  await wrapper.get('button').trigger('click')
  expect(post).toHaveBeenCalledWith(
    'plugins/vdf/pools/pool/actions/check_policy',
    expect.objectContaining({ simulate: true })
  )
  await wrapper.setProps({ candidate: 'two' })
  pending.resolve({ document: 'one', hosts: [{ host: 'one', hostName: 'previous-host', error: 'offline' }] })
  await flushPromises()
  expect(wrapper.text()).not.toContain('previous-host')
  post.mockResolvedValueOnce({ document: 'two', hosts: [{ host: 'two', hostName: 'current-host', error: 'offline' }] })
  await wrapper.get('button').trigger('click')
  await flushPromises()
  expect(wrapper.text()).toContain('current-host')
  wrapper.unmount()
})
