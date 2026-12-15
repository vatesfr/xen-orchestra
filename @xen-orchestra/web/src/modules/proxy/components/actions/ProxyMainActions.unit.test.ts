import ProxyMainActions from '@/modules/proxy/components/actions/ProxyMainActions.vue'
import { useXoProxyActions } from '@/modules/proxy/composables/use-xo-proxy-actions.composable.ts'
import { createProxy } from '@/test/create-proxy.ts'
import { findTooltipContent } from '@/test/find-tooltip-content.ts'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { resetStubs } from '@/test/reset-stubs.ts'
import { mockedExport } from '@/test/spy-on-module.ts'
import type { LeafActionItem } from '@core/components/menu/VtsActionsMenu.vue'
import UiButton from '@core/components/ui/button/UiButton.vue'
import { mount } from '@vue/test-utils'
import { ref } from 'vue'

const edit = vi.fn()
const upgrade = vi.fn()

const useActions = mockedExport(useXoProxyActions)

beforeEach(() => {
  resetStubs(edit, upgrade)

  mockActions()
})

function mockActions({
  isUpgradeAvailable = true,
  upgradeOverrides = {},
}: { isUpgradeAvailable?: boolean; upgradeOverrides?: Partial<LeafActionItem> } = {}) {
  useActions.mockReturnValue({
    isUpgradeAvailable: ref(isUpgradeAvailable),
    editAction: ref<LeafActionItem>({ label: 'Edit', icon: 'action:edit', onClick: edit }),
    upgradeAction: ref<LeafActionItem>({
      label: 'Upgrade',
      icon: 'action:download',
      onClick: upgrade,
      ...upgradeOverrides,
    }),
    moreActions: ref([]),
  })
}

function mountButtons() {
  return mount(ProxyMainActions, {
    props: { proxy: createProxy() },
    global: createGlobalTestConfig(),
  }).findAllComponents(UiButton)
}

function readButtons() {
  return mountButtons().map(button => ({
    label: button.text(),
    icon: button.props('leftIcon'),
    variant: button.props('variant'),
  }))
}

it('offers to edit the proxy, then to upgrade it when an update is available', () => {
  expect(readButtons()).toEqual([
    { label: 'Edit', icon: 'action:edit', variant: 'tertiary' },
    { label: 'Upgrade', icon: 'action:download', variant: 'tertiary' },
  ])
})

it('offers only to edit the proxy when no update is available', () => {
  mockActions({ isUpgradeAvailable: false })

  expect(readButtons()).toEqual([{ label: 'Edit', icon: 'action:edit', variant: 'tertiary' }])
})

it('runs the action of the clicked button', async () => {
  const [editButton, upgradeButton] = mountButtons()

  await editButton.trigger('click')
  await upgradeButton.trigger('click')

  expect(edit).toHaveBeenCalledOnce()
  expect(upgrade).toHaveBeenCalledOnce()
})

it('disables the button, with the reason as tooltip, when its action cannot run', async () => {
  mockActions({ upgradeOverrides: { disabled: true, hint: 'The proxy is being upgraded' } })
  const [, upgradeButton] = mountButtons()

  expect(upgradeButton.props('disabled')).toBe(true)
  expect(await findTooltipContent(upgradeButton.element)).toBe('The proxy is being upgraded')
})

it('has no tooltip when the action can run', async () => {
  const [, upgradeButton] = mountButtons()

  expect(await findTooltipContent(upgradeButton.element)).toBe(false)
})

it('shows the button as busy while its action runs', () => {
  mockActions({ upgradeOverrides: { busy: true } })
  const [, upgradeButton] = mountButtons()

  expect(upgradeButton.props('busy')).toBe(true)
})
