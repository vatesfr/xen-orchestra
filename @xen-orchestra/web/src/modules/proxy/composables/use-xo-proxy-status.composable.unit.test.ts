import { useXoProxyStatus } from '@/modules/proxy/composables/use-xo-proxy-status.composable.ts'
import { useXoProxyHealth } from '@/modules/proxy/remote-resources/use-xo-proxy-health.ts'
import { useXoProxyUpdaterState } from '@/modules/proxy/remote-resources/use-xo-proxy-updater-state.ts'
import { createProxy } from '@/test/create-proxy.ts'
import { t } from '@/test/i18n.ts'
import { mountComposable } from '@/test/mount-composable.ts'
import { mockedExport } from '@/test/spy-on-module.ts'
import { ref } from 'vue'

const useHealth = mockedExport(useXoProxyHealth)
const useUpdaterState = mockedExport(useXoProxyUpdaterState)

type ResourceState = { isReady?: boolean; hasError?: boolean }

function mockHealth({ isReady = true, hasError = false }: ResourceState = {}) {
  useHealth.mockReturnValue({
    isProxyHealthReady: ref(isReady),
    hasProxyHealthError: ref(hasError),
    isProxyHealthFetching: ref(false),
    reloadProxyHealth: vi.fn(),
  })
}

function mockUpdaterState(state: string | undefined, { isReady = true, hasError = false }: ResourceState = {}) {
  useUpdaterState.mockReturnValue({
    proxyUpdaterState: ref(state === undefined ? undefined : { level: 'info', message: 'Updater message', state }),
    isProxyUpdaterStateReady: ref(isReady),
    hasProxyUpdaterStateError: ref(hasError),
  })
}

beforeEach(() => {
  mockHealth()
  mockUpdaterState('xoa-up-to-date')
})

function mountStatus() {
  return mountComposable(() => useXoProxyStatus(() => createProxy())).wrapper.vm
}

describe('health', () => {
  it.each([
    {
      case: 'reachable when the check succeeded',
      health: {},
      expected: { label: 'status:reachable', accent: 'success' },
    },
    {
      case: 'unreachable when the check failed',
      health: { hasError: true },
      expected: { label: 'status:unreachable', accent: 'danger' },
    },
    {
      case: 'checking while the check runs',
      health: { isReady: false },
      expected: { label: 'status:checking', accent: 'muted' },
    },
  ])('is $case', ({ health, expected }) => {
    mockHealth(health)

    expect(mountStatus().health).toEqual({ label: t(expected.label), accent: expected.accent })
  })
})

describe('updatesState', () => {
  it.each([
    { state: 'xoa-upgrade-needed', expected: 'upgrade-available' },
    { state: 'updater-upgrade-needed', expected: 'upgrade-available' },
    { state: 'xoa-up-to-date', expected: 'up-to-date' },
    { state: 'installer-upgraded', expected: 'up-to-date' },
    { state: 'register-needed', expected: 'not-registered' },
    { state: 'error', expected: 'unknown' },
  ])('is $expected when the updater state is $state', ({ state, expected }) => {
    mockUpdaterState(state)

    expect(mountStatus().updatesState).toBe(expected)
  })

  it('is unreachable when the proxy is, whatever the updater state', () => {
    mockHealth({ hasError: true })
    mockUpdaterState('xoa-upgrade-needed')

    expect(mountStatus().updatesState).toBe('unreachable')
  })

  it('is unknown when the updater state cannot be read', () => {
    mockUpdaterState(undefined, { hasError: true })

    expect(mountStatus().updatesState).toBe('unknown')
  })

  it('is checking until the updater state is read', () => {
    mockUpdaterState(undefined, { isReady: false })

    expect(mountStatus().updatesState).toBe('checking')
  })
})

describe('isUpgradeAvailable', () => {
  it.each([
    { state: 'xoa-upgrade-needed', expected: true },
    { state: 'xoa-up-to-date', expected: false },
  ])('is $expected when the updater state is $state', ({ state, expected }) => {
    mockUpdaterState(state)

    expect(mountStatus().isUpgradeAvailable).toBe(expected)
  })
})
