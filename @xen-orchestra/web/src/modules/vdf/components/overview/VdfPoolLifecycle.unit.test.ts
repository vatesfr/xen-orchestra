import VdfPoolLifecycle from '@/modules/vdf/components/overview/VdfPoolLifecycle.vue'
import type { VdfPublishedPolicy } from '@/modules/vdf/types.ts'
import { emptyDocument } from '@/modules/vdf/utils/vdf-policy.util.ts'
import { fetchPost } from '@/shared/utils/fetch.util.ts'
import { createPool, OTHER_POOL_ID } from '@/test/create-pool.ts'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { t } from '@/test/i18n.ts'
import { mockOverlay, overlayMock } from '@/test/mock-overlay.ts'
import { mockedExport } from '@/test/spy-on-module.ts'
import { flushPromises, mount } from '@vue/test-utils'

mockOverlay()
const post = mockedExport(fetchPost)
const refresh = vi.fn(async () => {})
const pool = createPool()
const active: VdfPublishedPolicy = {
  key: 'vdf:policy',
  document: emptyDocument(),
  docId: 'abc',
  text: null,
  global: { revision: 4, inScope: true },
  canManageLifecycle: true,
  disabled: null,
}
const archive = { id: 'snapshot', docId: 'abc', disabledAt: '2026-10-31T12:15:00Z', disabledBy: null, canRestore: true }
const disabled: VdfPublishedPolicy = {
  key: null,
  document: null,
  docId: '',
  text: null,
  global: { revision: 6, inScope: false },
  canManageLifecycle: true,
  disabled: archive,
}

function page(policy: VdfPublishedPolicy) {
  return mount(VdfPoolLifecycle, {
    props: { pool, policy, unavailable: false, refresh },
    global: createGlobalTestConfig(),
  })
}

beforeEach(() => {
  overlayMock.reset()
  post.mockResolvedValue({ ok: true })
})

it('only offers disabling to an admin with an available local document', async () => {
  const wrapper = page(active)
  expect(wrapper.get('button').text()).toContain(t('firewall:lifecycle:disable'))
  await wrapper.setProps({ unavailable: true })
  expect(wrapper.find('button').exists()).toBe(false)
  for (const change of [
    { canManageLifecycle: undefined, canEdit: true },
    { canManageLifecycle: false },
    { document: null },
    { docId: '' },
    { global: { revision: 4, inScope: false, owner: 'other XO' } },
  ]) {
    await wrapper.setProps({ unavailable: false, policy: { ...active, ...change } })
    expect(wrapper.find('button').exists()).toBe(false)
  }
})

it('asks for confirmation with the pool name, respects cancellation and refreshes on success', async () => {
  const wrapper = page(active)
  const { open } = overlayMock.getOverlay()
  open.mockResolvedValueOnce({ event: 'onCancel' }).mockResolvedValueOnce({ event: 'onConfirm' })
  await wrapper.get('button').trigger('click')
  expect(open.mock.calls[0][0].props.title).toContain(pool.name_label)
  expect(open.mock.calls[0][0].props.message).toBe(t('firewall:lifecycle:disable:message'))
  expect(post).not.toHaveBeenCalled()
  await wrapper.get('button').trigger('click')
  await flushPromises()
  expect(post.mock.calls).toEqual([
    ['plugins/vdf/pools/pool-789/actions/disable', { expectedDocId: 'abc', revision: 4 }],
  ])
  expect(refresh).toHaveBeenCalledOnce()
})

it('shows disabled status to readers and explains an incomplete restore even without an archive', async () => {
  const wrapper = page({ ...disabled, canManageLifecycle: false })
  expect(wrapper.text()).toContain(t('firewall:lifecycle:disabled'))
  expect(wrapper.text()).toContain(t('firewall:lifecycle:disabled:info'))
  expect(wrapper.find('button').exists()).toBe(false)
  await wrapper.setProps({
    policy: { ...active, disabled: { ...archive, disabledAt: '', canRestore: false, error: 'missing history' } },
  })
  expect(wrapper.text()).toContain(t('firewall:lifecycle:partial'))
  expect(wrapper.text()).toContain('missing history')
  expect(wrapper.find('button').exists()).toBe(false)
})

it('restores by archive id and refreshes even on refusal', async () => {
  const wrapper = page(disabled)
  const { open } = overlayMock.getOverlay()
  open.mockResolvedValue({ event: 'onConfirm' })
  post.mockResolvedValueOnce({ ok: false, error: 'restore rejected' })
  await wrapper.get('button').trigger('click')
  await flushPromises()
  expect(open.mock.calls[0][0].props.message).toBe(t('firewall:lifecycle:restore:message'))
  expect(post.mock.calls).toEqual([['plugins/vdf/pools/pool-789/actions/restore', { id: 'snapshot', revision: 6 }]])
  expect(wrapper.text()).toContain('restore rejected')
  expect(refresh).toHaveBeenCalledOnce()
})

it.each([
  { pool: createPool({ id: OTHER_POOL_ID }) },
  { policy: { ...disabled, disabled: { ...archive, id: 'different' } } },
  { policy: { ...disabled, global: { revision: 7, inScope: false } } },
  { policy: { ...disabled, canManageLifecycle: false } },
  { policy: { ...disabled, docId: 'another document' } },
  { unavailable: true },
])('rejects a context change while the confirmation is open (%#)', async props => {
  const wrapper = page(disabled)
  overlayMock.getOverlay().open.mockImplementationOnce(async () => {
    await wrapper.setProps(props)
    return { event: 'onConfirm' }
  })
  await wrapper.get('button').trigger('click')
  await flushPromises()
  expect(wrapper.text()).toContain(t('firewall:lifecycle:conflict'))
  expect(post).not.toHaveBeenCalled()
})
