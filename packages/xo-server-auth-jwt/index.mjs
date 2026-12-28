import { createLogger } from '@xen-orchestra/log'
import { createRemoteJWKSet, decodeJwt, jwtVerify } from 'jose'

const log = createLogger('xo:xo-server-auth-jwt')

const WELL_KNOWN_PATH = '/.well-known/openid-configuration'

export const configurationSchema = {
  type: 'object',
  properties: {
    issuers: {
      type: 'array',
      title: 'Trusted issuers',
      description:
        'Each entry is an OpenID Connect issuer whose signed access tokens are accepted as XO credentials (`Authorization: Bearer <token>`).',
      minItems: 1,
      items: {
        type: 'object',
        properties: {
          issuer: {
            type: 'string',
            title: 'Issuer',
            description: 'Must equal the `iss` claim, e.g. `https://sso.example/realms/director`',
          },
          jwksUri: {
            type: 'string',
            title: 'JWKS URI',
            description: 'Public keys of the issuer. Discovered from the issuer when omitted.',
          },
          audience: {
            type: 'string',
            title: 'Audience',
            description: 'Required value of the `aud` claim',
          },
          usernameClaim: {
            type: 'string',
            title: 'Username claim',
            default: 'preferred_username',
          },
          groupsClaim: {
            type: 'string',
            title: 'Groups claim',
            default: 'groups',
          },
          groupPrefix: {
            type: 'string',
            title: 'Group prefix',
            description:
              'Prepended to the user and group names of this issuer, so that two issuers never share a group and no issuer can take over a local XO account. Defaults to the issuer host.',
          },
        },
        required: ['issuer', 'audience'],
      },
    },
  },
  required: ['issuers'],
}

/**
 * @typedef {{
 *   issuer: string,
 *   jwksUri?: string,
 *   audience: string,
 *   usernameClaim?: string,
 *   groupsClaim?: string,
 *   groupPrefix?: string,
 * }} IssuerConfig
 */

const PROVIDER_ID = 'jwt'

class AuthJwt {
  #conf
  #issuers = new Map()
  #xo

  constructor(xo) {
    this.#xo = xo
    this._authenticate = this._authenticate.bind(this)
  }

  async configure(conf, { loaded }) {
    this.#conf = conf
    if (loaded) {
      await this.unload()
      await this.load()
    }
  }

  async load() {
    this.#issuers.clear()

    // the plugin is registered before it is configured: nothing to trust yet
    const issuers = this.#conf?.issuers ?? []

    for (const issuerConf of issuers) {
      /** @type {IssuerConfig} */
      const conf = { usernameClaim: 'preferred_username', groupsClaim: 'groups', ...issuerConf }

      let { jwksUri } = conf
      if (jwksUri === undefined) {
        const res = await fetch(conf.issuer.replace(/\/$/, '') + WELL_KNOWN_PATH)
        if (!res.ok) {
          throw new Error(`cannot discover issuer ${conf.issuer}: HTTP ${res.status}`)
        }
        ;({ jwks_uri: jwksUri } = await res.json())
      }

      this.#issuers.set(conf.issuer, {
        conf,
        groupPrefix: conf.groupPrefix ?? new URL(conf.issuer).host + '/',
        jwks: createRemoteJWKSet(new URL(jwksUri)),
      })
    }

    this.#xo.registerAuthenticationProvider(this._authenticate)
  }

  unload() {
    this.#xo.unregisterAuthenticationProvider(this._authenticate)
  }

  /**
   * Authentication provider: accepts `{ bearer }` credentials.
   *
   * Returns `undefined` when the credentials are not for this provider, throws when the token is
   * invalid or the user is refused, and `{ userId, expiration, bypassOtp }` on success.
   */
  async _authenticate({ bearer }) {
    if (typeof bearer !== 'string' || bearer === '') {
      return
    }

    let unverified
    try {
      unverified = decodeJwt(bearer)
    } catch (error) {
      // not a JWT: let other providers handle these credentials
      return
    }

    const issuer = this.#issuers.get(unverified.iss)
    if (issuer === undefined) {
      log.warn('token from an untrusted issuer refused', { issuer: unverified.iss })
      return
    }

    const { conf, groupPrefix, jwks } = issuer
    const { payload } = await jwtVerify(bearer, jwks, { issuer: conf.issuer, audience: conf.audience })

    const { sub, exp } = payload
    if (typeof sub !== 'string' || sub === '') {
      throw new Error('token without a sub claim')
    }
    // Prefixed like the groups: with `mergeProvidersUsers`, an unprefixed name equal to a local XO account would
    // be merged into that account, letting the issuer take it over
    const name = groupPrefix + (payload[conf.usernameClaim] ?? payload.email ?? sub)

    const user = await this.#xo.registerUser2(`${PROVIDER_ID}:${conf.issuer}`, {
      user: { id: sub, name },
    })

    // Administrators never go through a relaying portal: a stolen or replayed token must not give admin access
    if (user.permission === 'admin') {
      log.warn('administrator account refused for token authentication', { user: user.name })
      throw new Error('administrators cannot authenticate with a token')
    }

    const rawGroups = payload[conf.groupsClaim]
    const groups = (Array.isArray(rawGroups) ? rawGroups : rawGroups === undefined ? [] : [rawGroups]).map(
      group => groupPrefix + String(group).replace(/^\//, '')
    )
    await this._synchronizeGroups(user, groups, groupPrefix)

    return { bypassOtp: true, expiration: exp !== undefined ? exp * 1000 : undefined, userId: user.id }
  }

  /**
   * Same policy as xo-server-auth-oidc: XO groups of this provider mirror the token, by name.
   * Only groups carrying this issuer's prefix are touched.
   */
  async _synchronizeGroups(user, groups, groupPrefix) {
    const xo = this.#xo
    const xoGroups = await xo.getAllGroups()

    for (const xoGroup of xoGroups) {
      if (
        xoGroup.provider === PROVIDER_ID &&
        xoGroup.name.startsWith(groupPrefix) &&
        xoGroup.users.includes(user.id) &&
        !groups.includes(xoGroup.name)
      ) {
        await xo.removeUserFromGroup(user.id, xoGroup.id)
      }
    }

    for (const name of groups) {
      let xoGroup = xoGroups.find(group => group.provider === PROVIDER_ID && group.name === name)
      if (xoGroup === undefined) {
        xoGroup = await xo.createGroup({ name, provider: PROVIDER_ID })
      }
      if (!xoGroup.users.includes(user.id)) {
        await xo.addUserToGroup(user.id, xoGroup.id)
      }
    }
  }
}

// xo-server reads the schema from the default export, as for ESM plugins such as xo-server-openmetrics
function pluginFactory({ xo }) {
  return new AuthJwt(xo)
}
pluginFactory.configurationSchema = configurationSchema

export default pluginFactory
