import type { FrontXoPlugin } from '@/modules/plugin/remote-resources/use-xo-plugin-collection.ts'
import { defineCollectionMock } from '@/test/define-collection-mock.ts'

// The real collection would open an SSE subscription
export const { state: pluginCollectionMock, mock: mockXoPluginCollection } = defineCollectionMock(
  () => import('@/modules/plugin/remote-resources/use-xo-plugin-collection.ts'),
  'useXoPluginCollection',
  {
    singular: 'Plugin',
    plural: 'Plugins',
    state: () => ({ plugins: [] as FrontXoPlugin[], arePluginsReady: true }),
  }
)
