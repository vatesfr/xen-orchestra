import { useXoVbdCollection } from '@/modules/vbd/remote-resources/use-xo-vbd-collection.ts'
import { type FrontXoVdi, vdiFields } from '@/modules/vdi/remote-resources/use-xo-vdi-collection.ts'
import { useWatchCollection } from '@/shared/composables/watch-collection.composable.ts'
import { useXoCollectionState } from '@/shared/composables/xo-collection-state/use-xo-collection-state.ts'
import { BASE_URL } from '@/shared/utils/fetch.util.ts'
import { defineRemoteResource } from '@core/packages/remote-resource/define-remote-resource.ts'
import { useOncePerScope, waitForCollection } from '@core/packages/remote-resource/utils/remote-resource.util.ts'
import { toValue } from 'vue'

export const useXoVmVdisCollection = defineRemoteResource({
  url: (vmId: string) => `${BASE_URL}/vms/${vmId}/vdis?fields=${vdiFields.join(',')}&ndjson=true`,
  stream: true,
  initialData: () => [] as FrontXoVdi[],
  initWatchCollection: () =>
    useWatchCollection<FrontXoVdi>({
      collectionId: 'vmVdi',
      resource: 'VDI',
      fields: vdiFields,
      async predicate(obj, context) {
        if (context === undefined || context.args === undefined || Array.isArray(obj)) {
          return true
        }

        const [id] = context.args
        const vmId = toValue(id)

        const { vbds } = await waitForCollection(useOncePerScope(useXoVbdCollection, context))

        const vdiVbdIds = new Set(obj.$VBDs)

        return vbds.value.some(vbd => vbd.VM === vmId && vdiVbdIds.has(vbd.id))
      },
    }),
  state: (vmVdis, context) => {
    return useXoCollectionState(vmVdis, {
      context,
      baseName: 'vmVdi',
    })
  },
})
