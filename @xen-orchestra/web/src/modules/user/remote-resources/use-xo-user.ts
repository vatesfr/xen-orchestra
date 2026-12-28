import { BASE_URL } from '@/shared/utils/fetch.util.ts'
import { defineRemoteResource } from '@core/packages/remote-resource/define-remote-resource.ts'
import type { XoUser } from '@vates/types'

export const userResourceFields = [
  'authProviders',
  'email',
  'firstname',
  'groups',
  'id',
  'lastname',
  'name',
  'permission',
  'preferences',
  'pw_hash',
  'username',
] as const satisfies readonly (keyof XoUser)[]

export const useXoUserResource = defineRemoteResource({
  url: (userId: string | undefined) => (userId !== undefined ? `${BASE_URL}/users/${userId}` : ''),
  initialData: () => undefined as XoUser | undefined,
  onDataReceived: async (user, receivedUser: XoUser) => {
    user.value = receivedUser
  },
  state: (user, context) => ({ user, isUserReady: context.isReady, hasUserError: context.hasError }),
})
