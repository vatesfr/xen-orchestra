import { useXoCurrentUserPrivilegeCollection } from '@/modules/user/remote-resources/use-xo-current-user-privilege-collection.ts'
import { useXoCurrentUser } from '@/modules/user/remote-resources/use-xo-current-user.ts'
import { hasPrivilegeOn, type SupportedActions, type SupportedResource } from '@xen-orchestra/acl'
import { computed } from 'vue'

type PrivilegeRequest<TResource extends SupportedResource> = {
  resource: TResource
  action: SupportedActions<TResource>
  objects: object | object[]
}

function isUndecidablePrivilegeError(error: unknown) {
  return error instanceof Error && 'code' in error && error.code === 'RBAC_UNKNOWN_RESULT'
}

export function useCurrentUserPrivileges() {
  const { currentUser } = useXoCurrentUser()

  const isAdmin = computed(() => currentUser.value?.permission === 'admin')

  const shouldFetchPrivileges = computed(() => currentUser.value !== undefined && !isAdmin.value)

  const { currentUserPrivileges, areCurrentUserPrivilegesReady } = useXoCurrentUserPrivilegeCollection({
    isEnabled: shouldFetchPrivileges,
  })

  const isReady = computed(
    () => currentUser.value !== undefined && (isAdmin.value || areCurrentUserPrivilegesReady.value)
  )

  function checkPrivilege<TResource extends SupportedResource>(
    request: PrivilegeRequest<TResource>,
    knownFields?: string[]
  ) {
    if (currentUser.value === undefined || !isReady.value) {
      return false
    }

    if (isAdmin.value) {
      return true
    }

    return hasPrivilegeOn({
      user: currentUser.value,
      userPrivileges: currentUserPrivileges.value,
      ...request,
      knownFields,
    })
  }

  function can<TResource extends SupportedResource>(request: PrivilegeRequest<TResource>) {
    try {
      return checkPrivilege(request)
    } catch (error) {
      console.error(error)

      return false
    }
  }

  function maybeCan<TResource extends SupportedResource>(request: PrivilegeRequest<TResource>) {
    try {
      return checkPrivilege(request, [])
    } catch (error) {
      if (isUndecidablePrivilegeError(error)) {
        return true
      }

      console.error(error)

      return false
    }
  }

  return { can, maybeCan, isAdmin, isReady }
}
