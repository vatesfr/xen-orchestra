import PluginsTable from '@/modules/plugin/components/list/PluginsTable.vue'
import type { FrontXoPlugin } from '@/modules/plugin/remote-resources/use-xo-plugin-collection.ts'
import { createPlugin } from '@/test/create-plugin.ts'
import { createTestRouter } from '@/test/create-test-router.ts'
import { findTableColumn } from '@/test/find-table-cells.ts'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { t } from '@/test/i18n.ts'
import { pluginActionsMock, mockXoPluginActions } from '@/test/mock-xo-plugin-actions.ts'
import VtsActionCell from '@core/components/table/cells/VtsActionCell.vue'
import UiButtonIcon from '@core/components/ui/button-icon/UiButtonIcon.vue'
import { mount } from '@vue/test-utils'

mockXoPluginActions()

beforeEach(() => {
  pluginActionsMock.reset()
})

function mountTable(router = createTestRouter(), plugins = [createPlugin()]) {
  return mount(PluginsTable, {
    props: { plugins, busy: false, error: false },
    global: createGlobalTestConfig({ router }),
  })
}

it('offers to load and configure the plugin in its row, then the other actions', () => {
  const { loadAction, configureAction, moreActions } = pluginActionsMock.setActions()
  const actionCell = mountTable().getComponent(VtsActionCell)

  expect(actionCell.props('actions')).toEqual([configureAction.value, loadAction.value, ...moreActions.value])
})

it('selects the plugin of the row to show it in the side panel', async () => {
  const router = createTestRouter()
  const actionCell = mountTable(router).getComponent(VtsActionCell)

  await actionCell.getComponent(UiButtonIcon).trigger('click')

  await vi.waitFor(() => expect(router.currentRoute.value.query.id).toBe('transport-email'))
})

it('lists the plugins by name', () => {
  const plugins = (['transport-slack', 'auth-ldap', 'backup-reports'] as const).map(name =>
    createPlugin({ id: name as FrontXoPlugin['id'], name })
  )

  expect(findTableColumn(mountTable(createTestRouter(), plugins), t('plugin'))).toEqual([
    'auth-ldap',
    'backup-reports',
    'transport-slack',
  ])
})
