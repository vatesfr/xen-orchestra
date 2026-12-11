import { useCurrentUserPrivileges } from '@/modules/user/composables/use-current-user-privileges.composable.ts'
import { useXoCurrentUser } from '@/modules/user/remote-resources/use-xo-current-user.ts'
import { useXoUserResource } from '@/modules/user/remote-resources/use-xo-user.ts'
import type { FrontXoVm } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import { computed, type MaybeRefOrGetter, toValue } from 'vue'
import { useI18n } from 'vue-i18n'

export function useXoVmCreator(vm: MaybeRefOrGetter<FrontXoVm>) {
  const { t } = useI18n()

  const { currentUser } = useXoCurrentUser()

  const { maybeCan } = useCurrentUserPrivileges()

  const creatorId = computed(() => toValue(vm).creation?.user)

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

  const creatorLabel = computed(() => creator.value?.name || creator.value?.email || t('unknown'))

  return { creator, creatorLabel }
}
