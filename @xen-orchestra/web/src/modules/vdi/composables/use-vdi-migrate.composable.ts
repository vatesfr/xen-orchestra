import { useXoVdiMigrateJob } from '@/modules/vdi/jobs/xo-vdi-migrate.job.ts'
import type { FrontXoVdi } from '@/modules/vdi/remote-resources/use-xo-vdi-collection.ts'
import { useOverlay } from '@core/packages/overlay/use-overlay.ts'
import { toComputed } from '@core/utils/to-computed.util.ts'
import { reactiveComputed } from '@vueuse/core'
import { type MaybeRefOrGetter, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'

export function useVdiMigrate(rawVdi: MaybeRefOrGetter<FrontXoVdi>) {
  const vdi = toComputed(rawVdi)
  const targetSrId = ref<string | undefined>(undefined)

  const route = useRoute()
  const router = useRouter()

  const {
    run,
    canRun: canMigrateVdi,
    isRunning: isMigratingVdi,
    errorMessage: migrateVdiErrorMessage,
    isRestricted: isMigrateVdiRestricted,
  } = useXoVdiMigrateJob(() => [vdi.value], targetSrId)

  const { open } = useOverlay({
    component: () => import('@/modules/vdi/components/drawer/VdiMigrateDrawer.vue'),
    events: {
      onConfirm: (srId: string) => {
        targetSrId.value = srId

        const migratedVdiId = vdi.value.id

        run({
          detached: true,
          onSuccess: ([result]) => {
            if (!result || result.status === 'rejected') {
              console.error(`Failed to migrate VDI ${migratedVdiId}`)
              return
            }

            if (route.query.id === migratedVdiId) {
              void router.replace({ query: { ...route.query, id: result.value.id } })
            }
          },
        })
      },
      onCancel: true,
    },
  })

  const props = reactiveComputed(() => ({
    vdi: vdi.value,
  }))

  function migrateVdi() {
    return open({ props })
  }

  return {
    migrateVdi,
    canMigrateVdi,
    isMigratingVdi,
    migrateVdiErrorMessage,
    isMigrateVdiRestricted,
  }
}
