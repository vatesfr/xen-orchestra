import { useWatchCollection } from '@/shared/composables/watch-collection.composable.ts'
import { useXoCollectionState } from '@/shared/composables/xo-collection-state/use-xo-collection-state.ts'
import { BASE_URL } from '@/shared/utils/fetch.util.ts'
import { defineRemoteResource } from '@core/packages/remote-resource/define-remote-resource.ts'
import type { XoProxy } from '@vates/types'

export type FrontXoProxy = Pick<XoProxy, (typeof proxyFields)[number]>

const proxyFields = ['id', 'name', 'address', 'vmUuid', 'version'] as const satisfies readonly (keyof XoProxy)[]

export const useXoProxyCollection = defineRemoteResource({
  url: `${BASE_URL}/proxies?fields=${proxyFields.join(',')}&ndjson=true`,
  stream: true,
  initWatchCollection: () => useWatchCollection({ resource: 'proxy', fields: proxyFields }),
  initialData: () => [] as Pick<XoProxy, (typeof proxyFields)[number]>[],
  state: (proxies, context) =>
    useXoCollectionState(proxies, {
      context,
      baseName: ['proxy', 'proxies'],
    }),
})
