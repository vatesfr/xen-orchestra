import type { XoKubernetesCluster } from '@/modules/kubernetes/types/xo-kubernetes.type.ts'
import { useCurrentUserPrivileges } from '@/modules/user/composables/use-current-user-privileges.composable.ts'
import { useXoCurrentUser } from '@/modules/user/remote-resources/use-xo-current-user.ts'
import { useXoUserResource } from '@/modules/user/remote-resources/use-xo-user.ts'
import { getUserDisplayName } from '@/modules/user/utils/xo-user.util.ts'
import { computed, type MaybeRefOrGetter, toValue } from 'vue'
import { useI18n } from 'vue-i18n'

export function useKubernetesClusterCreator(cluster: MaybeRefOrGetter<XoKubernetesCluster>) {
  const { t } = useI18n()

  const { currentUser } = useXoCurrentUser()

  const { maybeCan } = useCurrentUserPrivileges()

  const creatorId = computed(() => toValue(cluster).created_by_xo_user_id)

  const canReadCreator = computed(() => {
    if (creatorId.value === undefined) {
      return false
    }

    if (creatorId.value === currentUser.value?.id) {
      return true
    }

    return maybeCan({ resource: 'user', action: 'read', objects: { id: creatorId.value } })
  })

  const { user: creator } = useXoUserResource({ isEnabled: canReadCreator }, creatorId)

  const creatorLabel = computed(() => (creator.value === undefined ? t('unknown') : getUserDisplayName(creator.value)))

  return { creator, creatorLabel }
}
