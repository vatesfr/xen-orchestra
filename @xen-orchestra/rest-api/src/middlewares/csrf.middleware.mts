import type { NextFunction, Response, Request } from 'express'
import { ApiError } from '../helpers/error.helper.mjs'

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS'])

function isSameOrigin(req: Request, origin: string): boolean {
  const forwarded = req.ip !== req.socket.remoteAddress
  const host = (forwarded && req.get('x-forwarded-host')?.split(',')[0].trim()) || req.headers.host
  try {
    const expected = new URL(`http://${host}`)
    const actual = new URL(origin)
    return (
      actual.hostname === expected.hostname &&
      (actual.port === '' || expected.port === '' || actual.port === expected.port)
    )
  } catch {
    return false
  }
}

// another site, or another origin of the same site (e.g. another subdomain), which gets the `lax` cookie too
function isCrossOrigin(req: Request): boolean {
  const secFetchSite = req.headers['sec-fetch-site']
  if (secFetchSite !== undefined) {
    return secFetchSite === 'cross-site' || secFetchSite === 'same-site'
  }

  const { origin } = req.headers
  return origin !== undefined && !isSameOrigin(req, origin)
}

export function rejectCrossSiteMutation(req: Request, res: Response, next: NextFunction) {
  const isMutation = !SAFE_METHODS.has(req.method) || req.headers.upgrade !== undefined
  // res.locals.authType is setup by authentication.middleware#setupApiContext
  if (isMutation && res.locals.authType !== undefined && isCrossOrigin(req)) {
    return next(new ApiError('cross-site request rejected', 403))
  }

  next()
}
