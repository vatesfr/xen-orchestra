import type { NextFunction, Response, Request } from 'express'
import { ApiError } from '../helpers/error.helper.mjs'

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS'])

// `sameOriginOnly`: also reject another origin of the same site, e.g. another subdomain
function isCrossSite(req: Request, { sameOriginOnly = false } = {}): boolean {
  const secFetchSite = req.headers['sec-fetch-site']
  if (secFetchSite !== undefined) {
    return secFetchSite === 'cross-site' || (sameOriginOnly && secFetchSite === 'same-site')
  }

  const { origin } = req.headers
  if (origin !== undefined) {
    try {
      return new URL(origin).host !== req.headers.host
    } catch (error) {
      return true
    }
  }

  return false
}

export function rejectCrossSiteMutation(req: Request, res: Response, next: NextFunction) {
  // res.locals.authType is setup by authentication.middleware#setupApiContext
  const isUpgrade = req.headers.upgrade !== undefined
  const isMutation = !SAFE_METHODS.has(req.method) || isUpgrade
  if (isMutation && res.locals.authType === 'token' && isCrossSite(req, { sameOriginOnly: isUpgrade })) {
    return next(new ApiError('cross-site request rejected', 403))
  }

  next()
}
