import { createLogger } from '@xen-orchestra/log'
import type { NextFunction, Request, Response } from 'express'
import { unauthorized } from 'xo-common/api-errors.js'
import type { XoApp } from '@vates/types/xo-app'

import { ApiError } from '../helpers/error.helper.mjs'
import type { AuthenticatedRequest } from '../helpers/helper.type.mjs'

import { iocContainer } from '../ioc/ioc.mjs'
import { RestApi } from '../rest-api/rest-api.mjs'
import { ACL_MIDDLEWARE_NAME } from './acl.middleware.mjs'
import { parseBasicCredentials } from './basic-auth.helper.mjs'
import type { SecurityName } from '@vates/types'
const log = createLogger('xo:rest-api:authentication')

// TSOA spec require this function to be async
export async function expressAuthentication(req: AuthenticatedRequest, securityName: SecurityName, scopes: 'acl'[]) {
  if (securityName === 'none') {
    return undefined
  }

  const restApi = iocContainer.get(RestApi)
  const user = restApi.getCurrentUser()
  const authType = req.res.locals.authType

  if (securityName !== '*' && authType !== securityName) {
    throw new ApiError(`invalid authentification. please use ${securityName} authentication`, 401)
  }

  if (user.permission === 'admin') {
    return user
  }

  // This means the route requires authentication, but it doesn't need to be associated with a specific ACL.
  // The route's content will depend on the users' ACLs.
  // (For example: GET /vms -> empty array if no VMs ACL; GET /events -> only changes related to the users' ACLs will be sent)
  if (scopes.includes('acl')) {
    return user
  }

  const aclMiddleware = req.route.stack.find(layer => layer.name === ACL_MIDDLEWARE_NAME)
  if (aclMiddleware === undefined) {
    log.error(`${req.route.path} can only be used by an administrator`)
    throw unauthorized()
  }

  return user
}

const JWT_RE = /^[\w-]+\.[\w-]+\.[\w-]*$/
function isJwt(value: string): boolean {
  return JWT_RE.test(value)
}

export function setupApiContext(xoApp: XoApp) {
  return async (req: Request, res: Response, next: NextFunction) => {
    const { cookies, headers, ip, query } = req
    const { authorization } = headers
    const token = cookies.authenticationToken ?? cookies.token

    const hasToken = Boolean(token)
    const hasBasic = Boolean(authorization)

    if (hasToken && hasBasic) {
      return next(new ApiError('Having multiple authentication methods is not supported, please choose one', 400))
    }

    if (!hasToken && !hasBasic) {
      return xoApp.runWithApiContext(undefined, next)
    }

    const credentials = {}
    if (hasToken) {
      Object.assign(credentials, { token })
      res.locals.authType = 'token'
    } else {
      const [scheme, value] = authorization!.split(' ')
      if (value === undefined) {
        return next(new ApiError('Malformed Authorization header', 400))
      }

      if (scheme.toLowerCase() === 'bearer') {
        // a signed JWT (handled by an authentication plugin such as xo-server-auth-jwt) or a plain XO token
        Object.assign(credentials, isJwt(value) ? { bearer: value } : { token: value })
        res.locals.authType = 'bearer'
      } else {
        const { username, password } = parseBasicCredentials(value)
        Object.assign(credentials, { username, password, otp: query.otp })
        res.locals.authType = 'basic'
      }
    }

    try {
      const { user } = await xoApp.authenticateUser(credentials, { ip }, { bypassTaskCreation: hasToken })
      return xoApp.runWithApiContext(user, next)
    } catch (error) {
      return next(error)
    }
  }
}
