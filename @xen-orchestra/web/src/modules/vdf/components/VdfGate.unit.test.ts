import VdfGate from '@/modules/vdf/components/VdfGate.vue'
import type { useVdfAvailability } from '@/modules/vdf/composables/vdf-availability.composable.ts'
import { useVdfFirewallRights } from '@/modules/vdf/composables/vdf-rights.composable.ts'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { t } from '@/test/i18n.ts'
import { mockModule } from '@/test/spy-on-module.ts'
import { flushPromises, mount } from '@vue/test-utils'
import { defineComponent, h, ref } from 'vue'

const enabled = ref(true)

mockModule(import('@/modules/vdf/composables/vdf-availability.composable.ts'), () => ({
  useVdfAvailability: (() => ({
    isVdfEnabled: enabled,
    isVdfAvailabilityReady: ref(true),
    hasVdfAgent: (id: string) => id !== 'unmanaged',
  })) as typeof useVdfAvailability,
}))

// Use the real per-pool remote resource, including its cache and polling.
const access = defineComponent({
  props: { poolId: String },
  setup(props) {
    const { can, lockReason } = useVdfFirewallRights(() => props.poolId)
    return () =>
      h('span', [
        can('quarantine:add') ? 'add allowed' : lockReason('quarantine:add'),
        can('quarantine:remove') ? 'release allowed' : lockReason('quarantine:remove'),
      ])
  },
})

function openPage(poolId?: string) {
  return mount(VdfGate, {
    props: { poolId },
    slots: { default: 'firewall page' },
    global: createGlobalTestConfig(),
  })
}

beforeEach(() => {
  vi.useFakeTimers()
  enabled.value = true
})

afterEach(async () => {
  // Let the remote resource evict entries after the last subscriber leaves.
  await vi.advanceTimersByTimeAsync(10_001)
  vi.useRealTimers()
})

it('waits for the pool decision, follows role changes and hides the page when read access is revoked', async () => {
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ rights: { read: true, 'quarantine:add': true } }))
    .mockResolvedValueOnce(Response.json({ rights: { read: true, 'quarantine:remove': true } }))
    .mockResolvedValueOnce(new Response(null, { status: 403 }))
    .mockResolvedValueOnce(Response.json({ rights: { read: true } }))
  vi.stubGlobal('fetch', fetch)
  const page = openPage('gate-role')
  const menu = mount(access, { props: { poolId: 'gate-role' }, global: createGlobalTestConfig() })
  expect(page.text()).not.toContain('firewall page')
  expect(menu.text()).toContain(t('loading'))
  await flushPromises()
  expect(page.text()).toContain('firewall page')
  expect(menu.text()).toContain('add allowed')
  expect(menu.text()).not.toContain('release allowed')
  await vi.advanceTimersByTimeAsync(60_000)
  expect(menu.text()).not.toContain('add allowed')
  expect(menu.text()).toContain('release allowed')
  await vi.advanceTimersByTimeAsync(60_000)
  expect(page.text()).toContain(t('firewall:gate:no-right', { right: t('firewall:right:read') }))
  expect(menu.text()).not.toContain('allowed')
  await vi.advanceTimersByTimeAsync(60_000)
  expect(page.text()).toContain('firewall page')
  expect(fetch).toHaveBeenCalledTimes(4)
  menu.unmount()
  page.unmount()
})

it('drops the previous pool decision when a VM moves and distinguishes a network failure from a denial', async () => {
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ canEdit: true }))
    .mockRejectedValueOnce(new Error('offline'))
  vi.stubGlobal('fetch', fetch)
  const page = openPage('gate-origin')
  await flushPromises()
  expect(page.text()).toContain('firewall page')
  await page.setProps({ poolId: 'gate-destination' })
  await flushPromises()
  expect(fetch).toHaveBeenLastCalledWith('/rest/v0/plugins/vdf/pools/gate-destination/policy')
  expect(page.text()).toContain(t('firewall:error:unreachable'))
  expect(page.text()).not.toContain('firewall page')
  page.unmount()
})

it('keeps the site route independent of any one pool and handles an absent agent or unloaded plugin', async () => {
  const fetch = vi.fn()
  vi.stubGlobal('fetch', fetch)
  const page = openPage()
  expect(page.text()).toContain('firewall page')
  expect(fetch).not.toHaveBeenCalled()
  await page.setProps({ poolId: 'unmanaged' })
  expect(page.text()).toContain(t('firewall:gate:no-agent'))
  enabled.value = false
  await flushPromises()
  expect(page.text()).toContain(t('firewall:gate:disabled'))
  page.unmount()
})
