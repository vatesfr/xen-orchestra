import { createLogger } from '@xen-orchestra/log'
import type { XoAuthenticationToken, XoUser } from '@vates/types'
import {
  forbiddenOperation,
  invalidCredentials,
  invalidParameters as invalidParametersError,
  noSuchObject,
} from 'xo-common/api-errors.js'

import { ApiError } from '../helpers/error.helper.mjs'
import type { RestApi } from '../rest-api/rest-api.mjs'
import { tooManyRequestsResp } from '../open-api/common/response.common.mjs'

const log = createLogger('xo:rest-api:user-service')

export class UserService {
  #restApi: RestApi

  constructor(restApi: RestApi) {
    this.#restApi = restApi
  }

  /**
   * @param currentToken authentication token of the current request, kept when changing your own password
   */
  async changePassword(
    user: XoUser,
    { oldPassword, newPassword }: { oldPassword?: string; newPassword: string },
    { currentToken, ip }: { currentToken?: string; ip?: string } = {}
  ): Promise<void> {
    const xoApp = this.#restApi.xoApp

    if (user.authProviders !== undefined && Object.keys(user.authProviders).length > 0) {
      throw forbiddenOperation('change password', 'synchronized users cannot change their passwords')
    }

    const currentUser = this.#restApi.getCurrentUser()
    const isSelf = currentUser.id === user.id
    if (isSelf) {
      if (oldPassword === undefined) {
        throw invalidParametersError('oldPassword is required to change your own password')
      }
      await this.#checkOldPassword(user, oldPassword, ip)
    }

    await xoApp.updateUser(user.id, { password: newPassword })

    // keep the session of the current request, sign out all the others
    const keptToken = isSelf ? currentToken : undefined
    try {
      await xoApp.deleteAuthenticationTokens({
        filter:
          keptToken === undefined
            ? { user_id: user.id }
            : { __and: [{ user_id: user.id }, { id: { __not: keptToken } }] },
      })
    } catch (error) {
      // the password has already been changed, do not report a failure to the client
      log.warn('failed to delete the authentication tokens after a password change', { error, userId: user.id })
    }
  }

  async deleteAuthenticationToken(
    userId: XoUser['id'],
    authenticationTokenId: XoAuthenticationToken['id']
  ): Promise<void> {
    const xoApp = this.#restApi.xoApp

    const tokens = await xoApp.getAuthenticationTokensForUser(userId)
    if (!tokens.some(token => token.id === authenticationTokenId)) {
      throw noSuchObject(authenticationTokenId, 'authentication-token')
    }

    // filter on the owner too: only a token of the given user must be deleted
    await xoApp.deleteAuthenticationTokens({ filter: { __and: [{ user_id: userId }, { id: authenticationTokenId }] } })
  }

  async updateAuthenticationToken(
    userId: XoUser['id'],
    authenticationTokenId: XoAuthenticationToken['id'],
    { description }: { description: string }
  ): Promise<void> {
    const xoApp = this.#restApi.xoApp

    const tokens = await xoApp.getAuthenticationTokensForUser(userId)
    if (!tokens.some(token => token.id === authenticationTokenId)) {
      throw noSuchObject(authenticationTokenId, 'authentication-token')
    }

    // filter on the owner too: only a token of the given user must be updated
    await xoApp.updateAuthenticationToken({ id: authenticationTokenId, user_id: userId }, { description })
  }

  // go through the sign-in flow to get its throttling, its failed-attempts log and its audit events
  async #checkOldPassword(user: XoUser, oldPassword: string, ip: string | undefined): Promise<void> {
    let authenticatedUser: XoUser
    try {
      ;({ user: authenticatedUser } = await this.#restApi.xoApp.authenticateUser(
        { username: user.email, password: oldPassword },
        { ip },
        { bypassOtp: true }
      ))
    } catch (error) {
      if (invalidCredentials.is(error)) {
        throw forbiddenOperation('change password', 'invalid old password')
      }
      if ((error as { code?: unknown }).code === 'TOO_FAST_AUTHENTICATION_TRIES') {
        throw new ApiError('too many attempts, try again later', tooManyRequestsResp.status)
      }
      throw error
    }
    if (authenticatedUser.id !== user.id) {
      throw forbiddenOperation('change password', 'invalid old password')
    }
  }
}
