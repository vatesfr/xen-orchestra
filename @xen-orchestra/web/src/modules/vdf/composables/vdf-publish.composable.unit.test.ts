import type { useXoHostCollection } from '@/modules/host/remote-resources/use-xo-host-collection.ts'
import type { useVdfAvailability } from '@/modules/vdf/composables/vdf-availability.composable.ts'
import type { useVdfMembers } from '@/modules/vdf/composables/vdf-members.composable.ts'
import { useVdfPolicy } from '@/modules/vdf/composables/vdf-policy.composable.ts'
import { useVdfPublish } from '@/modules/vdf/composables/vdf-publish.composable.ts'
import { emptyDocument } from '@/modules/vdf/utils/vdf-policy.util.ts'
import { fetchPost } from '@/shared/utils/fetch.util.ts'
import { createPool } from '@/test/create-pool.ts'
import { mockOverlay, overlayMock } from '@/test/mock-overlay.ts'
import { mountComposable } from '@/test/mount-composable.ts'
import { mockModule } from '@/test/spy-on-module.ts'
import { KEEP_OVERLAY_OPEN } from '@core/packages/overlay/symbols.ts'
import { flushPromises } from '@vue/test-utils'
import { ref } from 'vue'

mockOverlay()
mockModule(import('@/modules/host/remote-resources/use-xo-host-collection.ts'), () => ({
  useXoHostCollection: (() => ({ hosts: ref([]), areHostsReady: ref(true) })) as unknown as typeof useXoHostCollection,
}))
mockModule(import('@/modules/vdf/composables/vdf-availability.composable.ts'), () => ({
  useVdfAvailability: (() => ({ isVdfEnabled: ref(true) })) as unknown as typeof useVdfAvailability,
}))
mockModule(import('@/modules/vdf/composables/vdf-members.composable.ts'), () => ({
  useVdfMembers: (() => ({ areVmsReady: ref(false) })) as unknown as typeof useVdfMembers,
}))

it('preserves a draft but blocks an open review and forced publication while the pool is disabled', async () => {
  overlayMock.reset()
  const active = { rights: { read: true, publish: true }, document: emptyDocument(), docId: 'published' }
  const disabled = { ...active, document: null, docId: '', disabled: { id: 'snapshot' } }
  vi.stubGlobal(
    'fetch',
    vi
      .fn()
      .mockResolvedValueOnce(Response.json(active))
      .mockResolvedValueOnce(Response.json(disabled))
      .mockResolvedValueOnce(Response.json(active))
  )
  const pool = createPool()
  const { wrapper } = mountComposable(() => ({
    ...useVdfPolicy(pool),
    ...useVdfPublish({ kind: 'pool', pool }),
  }))
  const { vm } = wrapper
  try {
    await flushPromises()
    expect(vm.canEdit).toBe(true)
    vm.edit(document => {
      document.groups.web = { tags: ['web'] }
    })
    const modal = overlayMock.getOverlay<{ events: { onConfirm: (forced?: string[]) => Promise<unknown> } }>()
    modal.open.mockResolvedValue({ event: 'onCancel' })
    await vm.openPublish()
    expect(modal.open.mock.calls[0][0].props.isDisabled).toBe(false)
    await vm.reloadPublishedPolicy()
    expect(vm.canEdit).toBe(false)
    expect(vm.isDraftOutdated).toBe(false)
    expect(modal.open.mock.calls[0][0].props.isDisabled).toBe(true)
    expect(await modal.events.onConfirm([pool.id])).toBe(KEEP_OVERLAY_OPEN)
    await vm.openPublish()
    expect(modal.open).toHaveBeenCalledOnce()
    expect(fetchPost).not.toHaveBeenCalled()
    await vm.reloadPublishedPolicy()
    expect(vm.canEdit).toBe(true)
    expect(vm.hasDraft).toBe(true)
    expect(vm.document.groups.web).toEqual({ tags: ['web'] })
  } finally {
    vm.discardDraft()
    wrapper.unmount()
  }
})
