import type { NextFunction, Response, Request } from 'express'
import { ApiError } from '../helpers/error.helper.mjs'

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS'])

function isCrossSite(req: Request): boolean {
  const secFetchSite = req.headers['sec-fetch-site']
  if (secFetchSite !== undefined) {
    return secFetchSite === 'cross-site'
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
  if (!SAFE_METHODS.has(req.method) && res.locals.authType === 'token' && isCrossSite(req)) {
    return next(new ApiError('cross-site request rejected', 403))
  }

  next()
}
