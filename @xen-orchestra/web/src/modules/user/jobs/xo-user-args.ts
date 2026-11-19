import type { FrontXoUser } from '@/modules/user/remote-resources/use-xo-user-collection.ts'
import type { NewUserPayload } from '@/modules/user/types.ts'
import { defineJobArg } from '@core/packages/job'
import type { XoUser } from '@vates/types'

// `validate` reports a missing user, but the job identifies its arguments before
export const xoUserArg = defineJobArg<XoUser>({
  identify: (user: XoUser | undefined) => user?.id,
  toArray: false,
})

export const xoUsersArg = defineJobArg({
  identify: (user: FrontXoUser) => user.id,
  toArray: true,
})

export const newUserArg = defineJobArg({
  identify: (payload: NewUserPayload) => payload.user.name,
  toArray: false,
})
