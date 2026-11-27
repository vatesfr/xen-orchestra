import { useXoPluginActions } from '@/modules/plugin/composables/use-xo-plugin-actions.composable.ts'
import { createPluginActions } from '@/test/create-plugin-actions.ts'
import { mockedExport } from '@/test/spy-on-module.ts'

// The plugin actions run the plugin jobs, which call the REST API: a test reads the plugin they were asked for from
// `useXoPluginActions` and sets the actions they return, reset it in `beforeEach`
export const pluginActionsMock = {
  useXoPluginActions: mockedExport(useXoPluginActions),
  // The actions `createPluginActions` builds from `overrides` are returned from now on
  setActions(overrides?: Parameters<typeof createPluginActions>[0]) {
    const actions = createPluginActions(overrides)

    this.useXoPluginActions.mockReturnValue(actions)

    return actions
  },
  reset() {
    this.useXoPluginActions.mockReset()
    this.setActions()
  },
}
