import { useXoCurrentUserPrivilegeCollection } from '@/modules/user/remote-resources/use-xo-current-user-privilege-collection.ts'
import { useXoCurrentUser } from '@/modules/user/remote-resources/use-xo-current-user.ts'
import { hasPrivilegeOn, type SupportedActions, type SupportedResource } from '@xen-orchestra/acl'
import { computed } from 'vue'

export type PrivilegeRequest<TResource extends SupportedResource, TObject extends object> = {
  resource: TResource
  action: SupportedActions<TResource>
  objects: TObject | TObject[]
  knownFields?: readonly NoInfer<Extract<keyof TObject, string>>[]
}

function isUndecidablePrivilegeError(error: unknown) {
  return error instanceof Error && 'code' in error && error.code === 'RBAC_UNKNOWN_RESULT'
}

export function useCurrentUserPrivileges() {
  const { currentUser } = useXoCurrentUser()

  const isAdmin = computed(() => currentUser.value?.permission === 'admin')

  const shouldFetchPrivileges = computed(() => currentUser.value !== undefined && !isAdmin.value)

  const { currentUserPrivileges, areCurrentUserPrivilegesReady, hasCurrentUserPrivilegeFetchError } =
    useXoCurrentUserPrivilegeCollection({
      isEnabled: shouldFetchPrivileges,
    })

  const isReady = computed(
    () => currentUser.value !== undefined && (isAdmin.value || areCurrentUserPrivilegesReady.value)
  )

  const isSettled = computed(
    () => isReady.value || (shouldFetchPrivileges.value && hasCurrentUserPrivilegeFetchError.value)
  )

  function maybeCan<TResource extends SupportedResource, TObject extends object>({
    knownFields = [],
    ...privilege
  }: PrivilegeRequest<TResource, TObject>) {
    if (currentUser.value === undefined || !isReady.value) {
      return false
    }

    if (isAdmin.value) {
      return true
    }

    try {
      return hasPrivilegeOn({
        user: currentUser.value,
        userPrivileges: currentUserPrivileges.value,
        ...privilege,
        knownFields: [...knownFields],
      })
    } catch (error) {
      if (isUndecidablePrivilegeError(error)) {
        return true
      }

      console.error(error)

      return false
    }
  }

  function cannot<TResource extends SupportedResource, TObject extends object>(
    request: PrivilegeRequest<TResource, TObject>
  ) {
    return !maybeCan(request)
  }

  return { maybeCan, cannot, isAdmin, isReady, isSettled }
}
