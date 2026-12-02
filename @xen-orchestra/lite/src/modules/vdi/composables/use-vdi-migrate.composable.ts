import type { XenApiSr, XenApiVdi, XenApiVm } from '@/libs/xen-api/xen-api.types.ts'
import { useVdiMigrateJob } from '@/modules/vdi/jobs/vdi-migrate.job.ts'
import { useOverlay } from '@core/packages/overlay/use-overlay.ts'
import { toComputed } from '@core/utils/to-computed.util.ts'
import { type MaybeRefOrGetter, ref } from 'vue'

export function useVdiMigrate(rawVdi: MaybeRefOrGetter<XenApiVdi>, rawVm: MaybeRefOrGetter<XenApiVm>) {
  const vdi = toComputed(rawVdi)
  const vm = toComputed(rawVm)
  const targetSrs = ref<XenApiSr[]>([])

  const {
    run,
    canRun: canMigrateVdi,
    isRunning: isMigratingVdi,
    errorMessage: migrateVdiErrorMessage,
  } = useVdiMigrateJob(() => [vdi.value], targetSrs, vm)

  const { open } = useOverlay({
    component: () => import('@/modules/vdi/components/drawer/VdiMigrateDrawer.vue'),
    events: {
      onConfirm: (sr: XenApiSr) => {
        targetSrs.value = [sr]
        run({ detached: true })
      },
      onCancel: true,
    },
  })

  const migrateVdi = () => open({ props: { vdi: vdi.value } })

  return { migrateVdi, canMigrateVdi, isMigratingVdi, migrateVdiErrorMessage }
}
