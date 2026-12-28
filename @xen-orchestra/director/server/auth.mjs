// Browser session over OpenID Connect (authorization code + PKCE). Tokens stay on the server: the browser only
// holds an opaque session cookie (périmètre v1 §4.2).
import { createHash, randomBytes } from 'node:crypto'
import { createRemoteJWKSet, jwtVerify } from 'jose'

import { config } from './config.mjs'

const COOKIE = 'director_sid'
const sessions = new Map() // PoC: in memory, a restart logs everybody out
const pending = new Map() // state -> { verifier, nonce, returnTo, createdAt }

let provider
async function getProvider() {
  if (provider === undefined) {
    const res = await fetch(config.oidc.issuer + '/.well-known/openid-configuration')
    if (!res.ok) {
      throw new Error(`OpenID discovery failed: HTTP ${res.status}`)
    }
    const meta = await res.json()
    provider = { ...meta, jwks: createRemoteJWKSet(new URL(meta.jwks_uri)) }
  }
  return provider
}

const base64url = buffer => buffer.toString('base64url')
const redirectUri = () => config.publicUrl + '/auth/callback'

function readCookie(req, name) {
  for (const part of (req.headers.cookie ?? '').split(';')) {
    const [key, ...value] = part.trim().split('=')
    if (key === name) {
      return decodeURIComponent(value.join('='))
    }
  }
}

function setCookie(res, value, maxAge) {
  const secure = config.publicUrl.startsWith('https:') ? '; Secure' : ''
  res.setHeader('set-cookie', `${COOKIE}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure}`)
}

async function tokenRequest(params) {
  const { token_endpoint: tokenEndpoint } = await getProvider()
  const res = await fetch(tokenEndpoint, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: config.oidc.clientId, client_secret: config.oidc.clientSecret, ...params }),
  })
  const body = await res.json()
  if (!res.ok) {
    throw new Error(`token endpoint: ${body.error ?? res.status}`)
  }
  return body
}

function storeTokens(session, tokens) {
  session.accessToken = tokens.access_token
  session.refreshToken = tokens.refresh_token ?? session.refreshToken
  session.idToken = tokens.id_token ?? session.idToken
  session.expiresAt = Date.now() + tokens.expires_in * 1000
}

export async function login(req, res) {
  const { authorization_endpoint: authorizationEndpoint } = await getProvider()
  const state = base64url(randomBytes(24))
  const verifier = base64url(randomBytes(32))
  const nonce = base64url(randomBytes(16))
  pending.set(state, {
    verifier,
    nonce,
    returnTo: typeof req.query.returnTo === 'string' ? req.query.returnTo : '/',
    createdAt: Date.now(),
  })

  const url = new URL(authorizationEndpoint)
  url.search = new URLSearchParams({
    response_type: 'code',
    client_id: config.oidc.clientId,
    redirect_uri: redirectUri(),
    scope: 'openid',
    state,
    nonce,
    code_challenge: base64url(createHash('sha256').update(verifier).digest()),
    code_challenge_method: 'S256',
  })
  res.redirect(url.href)
}

export async function callback(req, res) {
  const { code, state } = req.query
  const flow = pending.get(state)
  pending.delete(state)
  if (flow === undefined || Date.now() - flow.createdAt > 10 * 60_000) {
    return res.status(400).send('Connexion expirée, recommencez.')
  }

  const tokens = await tokenRequest({
    grant_type: 'authorization_code',
    code,
    redirect_uri: redirectUri(),
    code_verifier: flow.verifier,
  })
  const { issuer, jwks } = await getProvider()
  const { payload } = await jwtVerify(tokens.id_token, jwks, { issuer, audience: config.oidc.clientId })
  if (payload.nonce !== flow.nonce) {
    return res.status(400).send('Connexion invalide.')
  }

  const sid = base64url(randomBytes(32))
  const session = {
    name: payload.name ?? payload.preferred_username ?? payload.sub,
    email: payload.email,
    groups: Array.isArray(payload.groups) ? payload.groups : [],
  }
  storeTokens(session, tokens)
  sessions.set(sid, session)
  setCookie(res, sid, 12 * 3600)
  // only relative paths: no open redirect
  res.redirect(flow.returnTo.startsWith('/') && !flow.returnTo.startsWith('//') ? flow.returnTo : '/')
}

export async function logout(req, res) {
  const sid = readCookie(req, COOKIE)
  const session = sessions.get(sid)
  sessions.delete(sid)
  setCookie(res, '', 0)
  const { end_session_endpoint: endSession } = await getProvider()
  if (session === undefined || endSession === undefined) {
    return res.redirect('/')
  }
  const url = new URL(endSession)
  url.search = new URLSearchParams({ id_token_hint: session.idToken, post_logout_redirect_uri: config.publicUrl + '/' })
  res.redirect(url.href)
}

/** Session of a request with a fresh access token, or undefined */
export async function getSession(req) {
  const session = sessions.get(readCookie(req, COOKIE))
  if (session === undefined) {
    return
  }
  if (session.expiresAt - Date.now() < 30_000) {
    try {
      storeTokens(session, await tokenRequest({ grant_type: 'refresh_token', refresh_token: session.refreshToken }))
    } catch {
      sessions.delete(readCookie(req, COOKIE))
      return
    }
  }
  return session
}

export async function requireSession(req, res, next) {
  try {
    const session = await getSession(req)
    if (session === undefined) {
      return res.status(401).json({ error: 'not authenticated' })
    }
    req.session = session
    next()
  } catch (error) {
    next(error)
  }
}
