import { useVdfLockRights } from '@/modules/vdf/composables/vdf-lock-rights.composable.ts'
import {
  lockTarget,
  useVdfLock,
  useVdfUnlock,
  type VdfLockState,
} from '@/modules/vdf/composables/vdf-lock.composable.ts'
import type { VdfLockRequest } from '@/modules/vdf/jobs/vdf-lock.job.ts'
import type { FrontXoVif, useXoVifCollection } from '@/modules/vif/remote-resources/use-xo-vif-collection.ts'
import { fetchGet, fetchPatch, fetchPost } from '@/shared/utils/fetch.util.ts'
import { createVif } from '@/test/create-vif.ts'
import { t } from '@/test/i18n.ts'
import { mockOverlay, overlayMock } from '@/test/mock-overlay.ts'
import { currentUserMock } from '@/test/mock-xo-current-user.ts'
import { mountComposable } from '@/test/mount-composable.ts'
import { mockedExport, mockModule } from '@/test/spy-on-module.ts'
import { KEEP_OVERLAY_OPEN } from '@core/packages/overlay/symbols.ts'
import { ref } from 'vue'

mockOverlay()
const vifs = ref<FrontXoVif[]>([])
mockModule(import('@/modules/vif/remote-resources/use-xo-vif-collection.ts'), () => ({
  useXoVifCollection: (() => ({ vifs, hasVifFetchError: ref(false) })) as unknown as typeof useXoVifCollection,
}))
const post = mockedExport(fetchPost)
const patch = mockedExport(fetchPatch)
const vif = createVif()
const target = lockTarget(vif, { vmName: 'one', proposal: { addresses: ['10.0.0.5'], optional: [] } })
const request = { vifId: vif.id, ipv4: ['10.0.0.5'], ipv6: ['2001:db8::5'] }
const row = {
  id: vif.id,
  networkId: vif.$network,
  vmId: vif.$VM,
  poolId: vif.$pool,
  mode: vif.lockingMode,
  requested: false,
  ipv4: true,
  ipv6: true,
  lockingMode: true,
  vdf: true,
}
const rights = 'plugins/vdf/vifs/actions/check_locking'

beforeEach(() => {
  overlayMock.reset()
  vifs.value = [vif]
  mockedExport(fetchGet).mockResolvedValue({ registered: false })
  currentUserMock.setAdmin(false)
})

function check() {
  const { wrapper } = mountComposable(() => ({ prepare: useVdfLockRights() }))
  return wrapper.vm.prepare([target])
}

it.each(['ipv4', 'ipv6', 'lockingMode'] as const)(
  'checks the PATCH field %s independently of legacy operate',
  async field => {
    const { restriction, refresh } = check()
    post.mockResolvedValue({ vifs: [{ ...row, [field]: false }] })
    await refresh()
    expect(restriction(target, 'xapi')).toBe(
      t(field === 'lockingMode' ? 'firewall:lock:rights:mode' : 'firewall:lock:rights:addresses')
    )
    expect(restriction(target, 'vdf')).toBeUndefined()
    vifs.value = [createVif({ lockingMode: 'locked' })]
    post.mockResolvedValue({ vifs: [{ ...row, mode: 'locked', [field]: false }] })
    await refresh()
    expect(restriction(target, 'relock')).toBe(
      field === 'lockingMode' ? undefined : t('firewall:lock:rights:addresses')
    )
  }
)

it('rejects missing and failed capabilities, removed VIFs, network moves and user changes', async () => {
  const { restriction, refresh } = check()
  post
    .mockRejectedValueOnce(new Error('unavailable'))
    .mockResolvedValueOnce({ vifs: [] })
    .mockResolvedValue({ vifs: [row] })
  await refresh()
  expect(restriction(target, 'xapi')).toBe(t('firewall:lock:rights:unknown'))
  await refresh()
  expect(restriction(target, 'xapi')).toBe(t('firewall:lock:rights:changed'))
  await refresh()
  expect(restriction(target, 'xapi')).toBeUndefined()
  vifs.value = []
  expect(restriction(target, 'xapi')).toBe(t('firewall:lock:rights:changed'))
  vifs.value = [createVif({ $network: 'other' as FrontXoVif['$network'] })]
  expect(restriction(target, 'vdf')).toBe(t('firewall:lock:rights:changed'))
  vifs.value = [vif]
  currentUserMock.currentUser.value = undefined
  expect(restriction(target, 'vdf')).toBe(t('firewall:lock:rights:unknown'))
})

it('checks again at confirmation and never switches from a denied XAPI update to VDF', async () => {
  const { wrapper } = mountComposable(useVdfLock)
  post.mockResolvedValueOnce({ vifs: [row] }).mockResolvedValueOnce({ vifs: [{ ...row, ipv4: false }] })
  const { open } = overlayMock.getOverlay()
  open.mockImplementation(async ({ props: { state }, events }) => {
    expect(state.restriction(target, 'xapi')).toBeUndefined()
    expect(await events.onConfirm([request])).toBe(KEEP_OVERLAY_OPEN)
    expect(state.restriction(target, 'xapi')).toBe(t('firewall:lock:rights:addresses'))
  })
  expect(await wrapper.vm.confirmLock([target])).toEqual([])
  expect(post.mock.calls.map(([url]) => url)).toEqual([rights, rights])
  expect(patch).not.toHaveBeenCalled()
})

it('keeps VDF requests pending until confirmed and only retries the failed interface in a mixed group', async () => {
  const { wrapper } = mountComposable(useVdfLock)
  const other = createVif({ id: 'other' as FrontXoVif['id'] })
  vifs.value = [vif, other]
  const requests: VdfLockRequest[] = [
    { ...request, withVdf: true },
    { ...request, vifId: other.id },
  ]
  const result = { vif: vif.id, locking: 'vdf', ipv4: request.ipv4, ipv6: ['2001:db8:0::5'], enforced: false }
  post.mockImplementation(async url => (url === rights ? { vifs: [row, { ...row, id: other.id }] } : result))
  patch.mockRejectedValueOnce(new Error('failed')).mockResolvedValueOnce(undefined)
  overlayMock.getOverlay().open.mockImplementation(async ({ props, events }) => {
    const state: VdfLockState = props.state
    expect(await events.onConfirm(requests)).toBe(KEEP_OVERLAY_OPEN)
    expect(state.pending).toEqual([vif.id])
    expect(state.errors).toEqual({ other: 'failed' })
    expect(await events.onConfirm(requests)).toBe(KEEP_OVERLAY_OPEN)
    expect(state.errors).toEqual({})
  })
  await wrapper.vm.confirmLock([target, { ...target, vifId: other.id }], { group: 'test' })
  expect(post.mock.calls.filter(([url]) => url !== rights)).toEqual([
    [
      `plugins/vdf/vifs/${vif.id}/actions/vdf_lock`,
      { ipv4: request.ipv4, ipv6: request.ipv6, expectedNetworkId: vif.$network },
    ],
  ])
  expect(patch.mock.calls).toEqual(
    Array(2).fill([
      'vifs/other',
      { allowedIpv4Addresses: request.ipv4, allowedIpv6Addresses: request.ipv6, lockingMode: 'locked' },
    ])
  )
})

it('does not present a different address list as applied, even if the agent enforces it', async () => {
  const { wrapper } = mountComposable(useVdfLock)
  post.mockImplementation(async url =>
    url === rights ? { vifs: [row] } : { vif: vif.id, locking: 'vdf', ipv4: [], ipv6: request.ipv6, enforced: true }
  )
  overlayMock.getOverlay().open.mockImplementation(async ({ props, events }) => {
    expect(await events.onConfirm([{ ...request, withVdf: true }])).toBe(KEEP_OVERLAY_OPEN)
    expect(props.state.errors[vif.id]).toBe(t('firewall:lock:rights:changed'))
  })
  expect(await wrapper.vm.confirmLock([target])).toEqual([])
})

it.each([true, false])('checks operate before clearing IPv4 and IPv6 when unlocking (allowed=%s)', async allowed => {
  vifs.value = [createVif({ other_config: { 'vdf:locking': 'locked' } })]
  const { wrapper } = mountComposable(useVdfUnlock)
  post.mockImplementation(async url =>
    url === rights
      ? { vifs: [{ ...row, requested: true, vdf: allowed, ipv4: false, ipv6: false }] }
      : { vif: vif.id, locking: 'unlocked' }
  )
  overlayMock.getOverlay().open.mockImplementation(async ({ props, events }) => {
    expect(props.state.restriction(target, 'unlock')).toBe(allowed ? undefined : t('firewall:lock:rights:vdf'))
    await events.onConfirm(true)
  })
  expect(await wrapper.vm.confirmUnlock({ ...target, allowed: [...request.ipv4, ...request.ipv6] })).toBe(allowed)
  expect(post.mock.calls.filter(([url]) => url !== rights)).toEqual(
    allowed ? [[`plugins/vdf/vifs/${vif.id}/actions/vdf_unlock`, { clear: true, expectedNetworkId: vif.$network }]] : []
  )
  expect(patch).not.toHaveBeenCalled()
})

it('accepts a VDF relock with matching agent confirmation even without PATCH privileges', async () => {
  vifs.value = [createVif({ other_config: { 'vdf:locking': 'locked' } })]
  const { wrapper } = mountComposable(useVdfLock)
  const locked = { ...target, lock: 'vdf-unenforced' as const }
  post.mockImplementation(async url =>
    url === rights
      ? { vifs: [{ ...row, requested: true, ipv4: false, ipv6: false, lockingMode: false }] }
      : { vif: vif.id, locking: 'vdf', ipv4: request.ipv4, ipv6: request.ipv6, enforced: true }
  )
  overlayMock.getOverlay().open.mockImplementation(async ({ props, events }) => {
    expect(props.state.restriction(locked, 'vdf')).toBeUndefined()
    await events.onConfirm([{ ...request, withVdf: true }])
    expect(props.state.pending).toEqual([])
  })
  expect(await wrapper.vm.confirmLock([locked])).toEqual([vif.id])
  expect(patch).not.toHaveBeenCalled()
})
