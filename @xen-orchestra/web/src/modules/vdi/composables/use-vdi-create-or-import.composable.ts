import type { VdiCreateOrImportPayload } from '@/modules/vdi/form/use-vdi-create-or-import-form.ts'
import type { VdiFormTarget } from '@/modules/vdi/form/use-vdi-form-base.ts'
import { type NewVdiPayload, useXoVdiCreateJob } from '@/modules/vdi/jobs/xo-vdi-create.job.ts'
import { type ImportVdiPayload, useXoVdiImportJob } from '@/modules/vdi/jobs/xo-vdi-import.job.ts'
import { VDI_SOURCE } from '@/shared/constants.ts'
import { useOverlay } from '@core/packages/overlay/use-overlay.ts'
import { toComputed } from '@core/utils/to-computed.util.ts'
import { reactiveComputed } from '@vueuse/core'
import { type MaybeRefOrGetter, ref } from 'vue'

export function useVdiCreateOrImport(rawTarget: MaybeRefOrGetter<VdiFormTarget>) {
  const target = toComputed(rawTarget)

  const createPayload = ref<NewVdiPayload>()

  const importPayload = ref<ImportVdiPayload>()

  const { run: runCreate, isRunning: isCreatingVdi } = useXoVdiCreateJob(createPayload)

  const { run: runImport, isRunning: isImportRunning } = useXoVdiImportJob(importPayload)

  function createVdi(payload: NewVdiPayload) {
    createPayload.value = payload

    runCreate({
      detached: true,
      onSuccess: ([result]) => {
        if (result.status === 'rejected') {
          console.error('Failed to create VDI', result.reason)
        }
      },
    })
  }

  // A failed import is logged by the job, as any detached run
  function importVdi(payload: ImportVdiPayload) {
    importPayload.value = payload

    runImport({ detached: true })
  }

  const { open } = useOverlay({
    component: () => import('@/modules/vdi/components/drawer/VdiCreateOrImportDrawer.vue'),
    events: {
      onConfirm: (result: VdiCreateOrImportPayload) => {
        if (result.source === VDI_SOURCE.FILE) {
          importVdi(result.payload)
        } else {
          createVdi(result.payload)
        }
      },
      onCancel: true,
    },
  })

  const props = reactiveComputed(() => ({
    target: target.value,
    isImportRunning: isImportRunning.value,
  }))

  function openCreateOrImportDrawer() {
    return open({ props })
  }

  return {
    openCreateOrImportDrawer,
    isCreatingVdi,
  }
}
