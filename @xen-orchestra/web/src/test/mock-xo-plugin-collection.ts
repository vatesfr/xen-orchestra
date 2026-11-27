import type { FrontXoPlugin } from '@/modules/plugin/remote-resources/use-xo-plugin-collection.ts'
import { defineCollectionMock } from '@/test/define-collection-mock.ts'

// The real collection would open an SSE subscription
const pluginCollection = defineCollectionMock(
  () => import('@/modules/plugin/remote-resources/use-xo-plugin-collection.ts'),
  'useXoPluginCollection',
  {
    singular: 'Plugin',
    plural: 'Plugins',
    state: () => ({ plugins: [] as FrontXoPlugin[], arePluginsReady: true }),
  }
)

// Shared state of the mocked plugin collection: a test sets the plugins it needs
export const pluginCollectionMock = pluginCollection.state

// Replaces the module in every test of the file: call it at the top level of the test file
export const mockXoPluginCollection = pluginCollection.mock
