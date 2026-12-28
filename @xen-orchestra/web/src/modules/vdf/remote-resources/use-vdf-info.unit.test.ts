import { useVdfInfo } from '@/modules/vdf/remote-resources/use-vdf-info.ts'
import { mountComposable } from '@/test/mount-composable.ts'
import { flushPromises } from '@vue/test-utils'

it('replaces plugin capabilities on downgrade and disables both routes on unload', async () => {
  vi.useFakeTimers()
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ techPreview: true, supportsSetQuarantine: true }))
    .mockResolvedValueOnce(Response.json({ techPreview: true }))
    .mockResolvedValueOnce(new Response(null, { status: 404 }))
    .mockResolvedValueOnce(Response.json({ techPreview: true, supportsSetQuarantine: true }))
  vi.stubGlobal('fetch', fetch)

  const { wrapper } = mountComposable(() => useVdfInfo())
  try {
    await flushPromises()
    expect(wrapper.vm.quarantineMode).toBe('dedicated')
    await vi.advanceTimersByTimeAsync(60_000)
    expect(wrapper.vm.quarantineMode).toBe('tags')
    await vi.advanceTimersByTimeAsync(60_000)
    expect(wrapper.vm.quarantineMode).toBeUndefined()
    await vi.advanceTimersByTimeAsync(60_000)
    expect(wrapper.vm.quarantineMode).toBe('dedicated')
    expect(fetch).toHaveBeenLastCalledWith('/rest/v0/plugins/vdf/info')
  } finally {
    wrapper.unmount()
    await vi.advanceTimersByTimeAsync(10_001)
    vi.useRealTimers()
  }
})
