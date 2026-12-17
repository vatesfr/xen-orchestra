import { useXoPbdCollection } from '@/modules/pbd/remote-resources/use-xo-pbd-collection.ts'
import { useXoSrUtils } from '@/modules/storage-repository/composables/xo-sr-utils.composable.ts'
import { isIsoSr, isSrWritable } from '@/modules/storage-repository/utils/xo-sr.util.ts'
import { useVdiSourcePrivileges } from '@/modules/vdi/composables/use-vdi-source-privileges.composable.ts'
import type { VdiCreateOrImportPayload } from '@/modules/vdi/form/use-vdi-create-or-import-form.ts'
import { type NewVdiPayload, useXoVdiCreateJob } from '@/modules/vdi/jobs/xo-vdi-create.job.ts'
import {
  type ImportVdiFromUrlPayload,
  useXoVdiImportFromUrlJob,
} from '@/modules/vdi/jobs/xo-vdi-import-from-url.job.ts'
import { type ImportVdiPayload, useXoVdiImportJob } from '@/modules/vdi/jobs/xo-vdi-import.job.ts'
import { getTargetSr, type VdiTarget } from '@/modules/vdi/utils/vdi-target.util.ts'
import { VDI_SOURCE } from '@/shared/constants.ts'
import { useOverlay } from '@core/packages/overlay/use-overlay.ts'
import { CONNECTION_STATUS } from '@core/types/connection.ts'
import { toComputed } from '@core/utils/to-computed.util.ts'
import { reactiveComputed } from '@vueuse/core'
import { computed, type MaybeRefOrGetter, ref } from 'vue'
import { useI18n } from 'vue-i18n'

export function useVdiCreateOrImport(rawTarget: MaybeRefOrGetter<VdiTarget>) {
  const { t } = useI18n()

  const target = toComputed(rawTarget)

  const sr = computed(() => getTargetSr(target.value))

  const { srConnectionStatus } = useXoSrUtils(sr)

  const { arePbdsReady } = useXoPbdCollection()

  const openCreateOrImportDrawerErrorMessage = computed(() => {
    // The SR of the VDI of a VM is picked in the drawer, among the writable ones
    if (sr.value === undefined) {
      return undefined
    }

    // An ISO SR takes no disk, but the ISO the server downloads from a URL
    const canTakeVdi = isSrWritable(sr.value) || isIsoSr(sr.value)

    if (!canTakeVdi) {
      return t('sr-is-unwritable')
    }

    // Until the PBDs are loaded, every SR would read as disconnected
    const isSrDisconnected = arePbdsReady.value && srConnectionStatus.value === CONNECTION_STATUS.DISCONNECTED

    if (isSrDisconnected) {
      return t('sr-is-disconnected')
    }

    return undefined
  })

  const canOpenCreateOrImportDrawer = computed(() => openCreateOrImportDrawerErrorMessage.value === undefined)

  const { isCreateOrImportRestricted: isOpenCreateOrImportDrawerRestricted } = useVdiSourcePrivileges(target)

  const createPayload = ref<NewVdiPayload>()

  const importPayload = ref<ImportVdiPayload>()

  const importFromUrlPayload = ref<ImportVdiFromUrlPayload>()

  const { run: runCreate, isRunning: isCreatingVdi } = useXoVdiCreateJob(createPayload)

  const { run: runImport, isRunning: isImportRunning } = useXoVdiImportJob(importPayload)

  const { run: runImportFromUrl } = useXoVdiImportFromUrlJob(importFromUrlPayload)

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

  function importVdiFromUrl(payload: ImportVdiFromUrlPayload) {
    importFromUrlPayload.value = payload

    runImportFromUrl({ detached: true })
  }

  const { open } = useOverlay({
    component: () => import('@/modules/vdi/components/drawer/VdiCreateOrImportDrawer.vue'),
    events: {
      onConfirm: (result: VdiCreateOrImportPayload) => {
        if (result.source === VDI_SOURCE.FILE) {
          importVdi(result.payload)
        } else if (result.source === VDI_SOURCE.URL) {
          importVdiFromUrl(result.payload)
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
    canOpenCreateOrImportDrawer,
    openCreateOrImportDrawerErrorMessage,
    isOpenCreateOrImportDrawerRestricted,
  }
}
