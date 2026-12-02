import PluginMoreActions from '@/modules/plugin/components/actions/PluginMoreActions.vue'
import { createPlugin } from '@/test/create-plugin.ts'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { pluginActionsMock } from '@/test/mock-xo-plugin-actions.ts'
import VtsActionItems from '@core/components/menu/VtsActionItems.vue'
import { findCallArgs } from '@core-test/find-call-args.ts'
import { mount } from '@vue/test-utils'

beforeEach(() => {
  pluginActionsMock.reset()
})

function mountMoreActions(plugin = createPlugin()) {
  return mount(PluginMoreActions, {
    props: { plugin },
    global: createGlobalTestConfig(),
  })
}

it('runs the actions on its plugin', () => {
  const plugin = createPlugin({ name: 'backup-reports' })

  mountMoreActions(plugin)

  expect(findCallArgs(pluginActionsMock.useXoPluginActions)[0]).toEqual(plugin)
})

it('offers the secondary actions only, the main ones being buttons', () => {
  const actions = pluginActionsMock.setActions()

  expect(mountMoreActions().getComponent(VtsActionItems).props('actions')).toEqual(actions.moreActions.value)
})
