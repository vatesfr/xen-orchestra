import { useXoKubernetesClusterCreateJob } from '@/modules/kubernetes/jobs/xo-kubernetes-cluster-create.job.ts'
import type { KubernetesClusterCreatePayload } from '@/modules/kubernetes/jobs/xo-kubernetes-cluster-create.job.ts'
import { useCurrentUserPrivileges } from '@/modules/user/composables/use-current-user-privileges.composable.ts'
import { useXoCurrentUser } from '@/modules/user/remote-resources/use-xo-current-user.ts'
import { KEEP_OVERLAY_OPEN } from '@core/packages/overlay/symbols.ts'
import { useOverlay } from '@core/packages/overlay/use-overlay.ts'
import { computed, ref } from 'vue'

export function useCreateKubernetesClusterDrawer() {
  const payload = ref<KubernetesClusterCreatePayload>()

  const { run, isRunning } = useXoKubernetesClusterCreateJob(payload)

  const { currentUser } = useXoCurrentUser()

  const { cannot } = useCurrentUserPrivileges()

  const isCreateClusterRestricted = computed(() =>
    cannot({ resource: 'kubernetes-cluster', action: 'create', objects: {} })
  )

  const { open: openDrawer } = useOverlay({
    component: () => import('@/modules/kubernetes/components/drawer/CreateClusterDrawer.vue'),
    events: {
      onConfirm: async (createPayload: KubernetesClusterCreatePayload) => {
        // TODO : created_by_xo_user_id should be passed at REST API level, not frontend
        payload.value = { ...createPayload, created_by_xo_user_id: currentUser.value?.id }

        try {
          await run()
        } catch (error) {
          console.error(`Failed to create cluster ${createPayload.name}:`, error)

          return KEEP_OVERLAY_OPEN
        }
      },
      onCancel: true,
    },
  })

  return { openDrawer, isRunning, isCreateClusterRestricted }
}
