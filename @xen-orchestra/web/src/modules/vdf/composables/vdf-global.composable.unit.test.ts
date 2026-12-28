import type { useXoHostCollection } from '@/modules/host/remote-resources/use-xo-host-collection.ts'
import { useVdfGlobalPolicy } from '@/modules/vdf/composables/vdf-global.composable.ts'
import { mountComposable } from '@/test/mount-composable.ts'
import { mockModule } from '@/test/spy-on-module.ts'
import { flushPromises } from '@vue/test-utils'
import { ref } from 'vue'

mockModule(import('@/modules/host/remote-resources/use-xo-host-collection.ts'), () => ({
  useXoHostCollection: (() => ({ hosts: ref([]), areHostsReady: ref(true) })) as unknown as typeof useXoHostCollection,
}))

it('requires a current global grant even when the user can administer individual pools', async () => {
  vi.useFakeTimers()
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ pools: [{ id: 'A' }], canEdit: false }))
    .mockResolvedValueOnce(Response.json({ pools: [{ id: 'A' }], canEdit: true }))
    .mockRejectedValueOnce(new Error('offline'))
  vi.stubGlobal('fetch', fetch)
  const { wrapper } = mountComposable(useVdfGlobalPolicy)
  try {
    expect(wrapper.vm.canEdit).toBe(false)
    await flushPromises()
    expect(wrapper.vm.pools).toEqual([{ id: 'A' }])
    expect(wrapper.vm.canEdit).toBe(false)
    await vi.advanceTimersByTimeAsync(10_000)
    expect(wrapper.vm.canEdit).toBe(true)
    await vi.advanceTimersByTimeAsync(10_000)
    expect(wrapper.vm.canEdit).toBe(false)
  } finally {
    wrapper.unmount()
    await vi.advanceTimersByTimeAsync(10_001)
    vi.useRealTimers()
  }
})
