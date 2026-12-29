import type { XoUser } from '@vates/types'

export interface UpdateUserRequestBody {
  firstname?: string
  lastname?: string
  name?: string
  permission?: XoUser['permission']
  preferences?: Omit<XoUser['preferences'], 'otp'>
  username?: string
}

export interface ChangeUserPasswordRequestBody {
  /**
   * Required when changing your own password
   * @minLength 1
   */
  oldPassword?: string
  /** @minLength 1 */
  newPassword: string
}
