import type { NextFunction, Response, Request } from 'express'
import { ApiError } from '../helpers/error.helper.mjs'

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS'])

// another site, or another origin of the same site (e.g. another subdomain), which gets the `lax` cookie too
function isCrossOrigin(req: Request): boolean {
  const secFetchSite = req.headers['sec-fetch-site']
  if (secFetchSite !== undefined) {
    return secFetchSite === 'cross-site' || secFetchSite === 'same-site'
  }

  const { origin } = req.headers
  if (origin !== undefined) {
    try {
      // without the port, which a reverse proxy may drop (nginx `Host $host`), and from `X-Forwarded-Host` behind a
      // trusted one (Apache without `ProxyPreserveHost`), see `http.useForwardedHeaders`
      return new URL(origin).hostname !== req.hostname
    } catch (error) {
      return true
    }
  }

  return false
}

export function rejectCrossSiteMutation(req: Request, res: Response, next: NextFunction) {
  // res.locals.authType is setup by authentication.middleware#setupApiContext
  const isCookieMutation = !SAFE_METHODS.has(req.method) && res.locals.authType === 'token'
  // whatever the authentication: another site can read a WebSocket, and a browser sends its cached basic credentials
  // with it. Clients which are not browsers (ws, curl, xo-cli) send neither `Origin` nor `Sec-Fetch-Site`.
  const isUpgrade = req.headers.upgrade !== undefined
  if ((isCookieMutation || isUpgrade) && isCrossOrigin(req)) {
    return next(new ApiError('cross-site request rejected', 403))
  }

  next()
}
