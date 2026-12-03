import type { XoUser } from '@vates/types'

export interface UpdateUserRequestBody {
  firstname?: string
  lastname?: string
  name?: string
  password?: string
  permission?: XoUser['permission']
  preferences?: Record<string, string>
  username?: string
}

export interface ChangeUserPasswordRequestBody {
  /** Required when changing your own password */
  oldPassword?: string
  /** @minLength 1 */
  newPassword: string
}
