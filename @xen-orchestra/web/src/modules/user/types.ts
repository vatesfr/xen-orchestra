import type { FrontXoGroup } from '@/modules/group/remote-resources/use-xo-group-collection.ts'
import type { FrontXoRole } from '@/modules/role/remote-resources/use-xo-role-collection.ts'
import type { FrontXoUser } from '@/modules/user/remote-resources/use-xo-user-collection.ts'

export type NewUserPayload = {
  user: {
    name: string
    username: string
    firstname: string
    lastname: string
    password: string
    permission: FrontXoUser['permission']
  }
  groupIds: FrontXoGroup['id'][]
  roleIds: FrontXoRole['id'][]
}
