const AUTHENTICATION_TOKEN_SEGMENT = /(\/authentication_tokens\/)[^/?#]+/gi

/**
 * Masks the secrets found in a request URL before it is logged.
 *
 * The id of an authentication token is the token itself: it must never end up in the logs.
 */
export function redactUrl(url: string): string {
  return url.replace(AUTHENTICATION_TOKEN_SEGMENT, '$1<redacted>')
}
