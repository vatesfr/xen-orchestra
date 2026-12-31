import t from 'tap'

import { NO_SESSION_ERROR_CODE, Xapi } from './index.mjs'
import XapiError from './_XapiError.mjs'

// Build a client without starting the event loop or opening any connection.
// The failover methods under test only rely on `_sessionOpen`/`_probeHost`,
// which the tests stub, so no XAPI is contacted.
const MASTER = '192.168.1.1'
const makeXapi = opts =>
  new Xapi({
    url: `https://user:password@${MASTER}`,
    watchEvents: false,
    ...opts,
  })

// A transport-level failure (no XAPI answered), as opposed to a XapiError.
const connError = code => Object.assign(new Error(code), { code })

t.test('candidateHostnames', t => {
  t.test('is seeded with the configured target', t => {
    t.same(makeXapi().candidateHostnames, [MASTER])
    t.end()
  })

  t.test('includes the addresses passed through opts', t => {
    const xapi = makeXapi({ candidateHostnames: ['192.168.1.2', '192.168.1.3'] })
    t.same(new Set(xapi.candidateHostnames), new Set([MASTER, '192.168.1.2', '192.168.1.3']))
    t.end()
  })

  t.test('_registerCandidateHostnames dedups and ignores non-string/empty values', t => {
    const xapi = makeXapi()
    xapi._registerCandidateHostnames(['192.168.1.2', MASTER, '', null, undefined, 42])
    t.same(new Set(xapi.candidateHostnames), new Set([MASTER, '192.168.1.2']))
    t.end()
  })

  t.test('_refreshCandidateHostnames prunes an ejected-but-alive host', t => {
    // Seeded with a member that is then ejected from the pool. An ejected host
    // typically stays powered on as its own standalone master with the same
    // credentials, so it would answer a failover probe and silently connect us
    // to the wrong pool — it must not linger in the candidate set once the live
    // membership no longer lists it.
    const ejected = '192.168.1.2'
    const xapi = makeXapi({ candidateHostnames: [ejected] })
    t.ok(xapi.candidateHostnames.includes(ejected), 'ejected host starts in the set')

    // current membership reported by host.get_all_records after the eject
    xapi._refreshCandidateHostnames([MASTER, '192.168.1.3'])

    t.same(new Set(xapi.candidateHostnames), new Set([MASTER, '192.168.1.3']))
    t.notOk(xapi.candidateHostnames.includes(ejected), 'ejected host was pruned')
    t.end()
  })

  t.test('_refreshCandidateHostnames preserves the current target even when not reported', t => {
    // `host.address` can differ from the address XO used to reach the host
    // (FQDN, management IP, NAT…), so the connected target must survive a
    // refresh that does not list it.
    const xapi = makeXapi()
    xapi._refreshCandidateHostnames(['192.168.1.3'])
    t.same(new Set(xapi.candidateHostnames), new Set([MASTER, '192.168.1.3']))
    t.end()
  })

  t.test('brackets bare IPv6 addresses so they are usable as URL hostnames', t => {
    // `host.address` is a bare IPv6 (no brackets), but URL hostnames require
    // brackets.
    const xapi = makeXapi()
    xapi._registerCandidateHostnames(['fe80::1', '192.168.1.3'])
    t.ok(xapi.candidateHostnames.includes('[fe80::1]'), 'bare IPv6 is bracketed')
    t.ok(xapi.candidateHostnames.includes('192.168.1.3'), 'IPv4 is left untouched')
    t.end()
  })

  t.end()
})

t.test('_probeHost', t => {
  // A resolved/rejected transport stub: `login` drives the login result,
  // `onLogout` observes the fire-and-forget logout.
  const stubTransport = (xapi, { login, onLogout = () => {} } = {}) => {
    xapi._createTransport = ({ url }) => {
      xapi._probedUrlHostname = url.hostname
      return (method, args) => {
        if (method === 'session.login_with_password') {
          return login ?? Promise.resolve('probe-session')
        }
        if (method === 'session.logout') {
          onLogout(args[0])
          return Promise.resolve()
        }
      }
    }
  }

  t.test('rejects when the connection is sessionId-based (no credentials to reuse)', async t => {
    const xapi = makeXapi()
    xapi._auth = { sessionId: 'opaque' } // no user/password
    xapi._createTransport = () => t.fail('should not open a transport without credentials')
    await t.rejects(xapi._probeHost('192.168.1.2'), /credentials/)
  })

  t.test('brackets a bare IPv6 candidate for the probe URL and return value', async t => {
    const xapi = makeXapi()
    stubTransport(xapi)
    const target = await xapi._probeHost('fe80::1')
    t.equal(xapi._probedUrlHostname, '[fe80::1]', 'IPv6 hostname is bracketed in the URL')
    t.equal(target, '[fe80::1]', 'returns the bracketed hostname')
  })

  t.test('follows HOST_IS_SLAVE to the (bracketed) master', async t => {
    const xapi = makeXapi()
    stubTransport(xapi, {
      login: Promise.reject(Object.assign(new Error('HOST_IS_SLAVE'), { code: 'HOST_IS_SLAVE', params: ['fe80::2'] })),
    })
    const target = await xapi._probeHost('192.168.1.2')
    t.equal(target, '[fe80::2]', 'redirected to the bracketed master address')
  })

  t.test('logs the probe session out once the host answers', async t => {
    const xapi = makeXapi()
    let loggedOut
    stubTransport(xapi, { onLogout: sessionId => (loggedOut = sessionId) })
    await xapi._probeHost('192.168.1.2')
    await new Promise(resolve => setImmediate(resolve)) // let the fire-and-forget logout run
    t.equal(loggedOut, 'probe-session', 'logged the probe session out')
  })

  t.end()
})

t.test('_sessionOpenWithFailover', t => {
  t.test('does not probe when the current target answers', async t => {
    const xapi = makeXapi({ candidateHostnames: ['192.168.1.2'] })
    let opens = 0
    xapi._sessionOpen = async () => {
      opens++
    }
    xapi._probeHost = async () => t.fail('should not probe when the target answers')

    await xapi._sessionOpenWithFailover()
    t.equal(opens, 1)
    t.equal(xapi._url.hostname, MASTER, 'target is unchanged')
  })

  t.test('fails over to a surviving member when the target is unreachable', async t => {
    const xapi = makeXapi({ candidateHostnames: ['192.168.1.2'] })
    let opens = 0
    xapi._sessionOpen = async () => {
      // first open is against the dead master, the retry against the survivor
      if (++opens === 1) {
        throw connError('ECONNRESET')
      }
    }
    xapi._probeHost = async hostname => {
      if (hostname === '192.168.1.2') {
        return hostname
      }
      throw connError('EHOSTUNREACH')
    }

    await xapi._sessionOpenWithFailover()
    t.equal(opens, 2, 'reopened the session after failover')
    t.equal(xapi._url.hostname, '192.168.1.2', 'switched to the survivor')
  })

  t.test('does not fail over on a XapiError (e.g. bad credentials)', async t => {
    const xapi = makeXapi({ candidateHostnames: ['192.168.1.2'] })
    xapi._sessionOpen = async () => {
      throw new XapiError('SESSION_AUTHENTICATION_FAILED', [])
    }
    xapi._probeHost = async () => t.fail('should not probe on a XapiError')

    await t.rejects(xapi._sessionOpenWithFailover(), XapiError)
    t.equal(xapi._url.hostname, MASTER, 'target is unchanged')
  })

  t.test('rethrows the original error when every member is unreachable', async t => {
    const xapi = makeXapi({ candidateHostnames: ['192.168.1.2'] })
    const original = connError('ECONNRESET')
    xapi._sessionOpen = async () => {
      throw original
    }
    xapi._probeHost = async () => {
      throw connError('EHOSTUNREACH')
    }

    await t.rejects(xapi._sessionOpenWithFailover(), original, 'surfaces the original error, not the probe failures')
  })

  t.end()
})

t.test('_failoverToSurvivor', t => {
  t.test('probes every member and reopens against the one that answers', async t => {
    const xapi = makeXapi({ candidateHostnames: ['192.168.1.2'] })
    let opens = 0
    xapi._sessionOpen = async () => {
      opens++
    }
    xapi._probeHost = async hostname => {
      if (hostname === '192.168.1.2') {
        return hostname
      }
      throw connError('EHOSTUNREACH')
    }

    await xapi._failoverToSurvivor()
    t.equal(xapi._url.hostname, '192.168.1.2', 'switched to the survivor')
    t.equal(opens, 1, 'reopened the session')
  })

  t.test('keeps the current target when it is the one that recovers', async t => {
    const xapi = makeXapi({ candidateHostnames: ['192.168.1.2'] })
    let opens = 0
    xapi._sessionOpen = async () => {
      opens++
    }
    xapi._probeHost = async hostname => {
      if (hostname === MASTER) {
        return hostname
      }
      throw connError('EHOSTUNREACH')
    }

    await xapi._failoverToSurvivor()
    t.equal(xapi._url.hostname, MASTER, 'target is unchanged')
    t.equal(opens, 1, 'reopened the session')
  })

  t.test('throws without reopening when no member answers', async t => {
    const xapi = makeXapi({ candidateHostnames: ['192.168.1.2'] })
    let opens = 0
    xapi._sessionOpen = async () => {
      opens++
    }
    xapi._probeHost = async () => {
      throw connError('EHOSTUNREACH')
    }

    await t.rejects(xapi._failoverToSurvivor())
    t.equal(opens, 0, 'did not try to reopen a session')
  })

  t.end()
})

// The event loop lost the master: a probe (on its own transport) found it
// back, but the re-login on the main connection is reset because XAPI is still
// restarting, which is what happens right after a toolstack restart.
t.test('re-login after a failover', t => {
  const OLD_SESSION = 'OpaqueRef:old-session'
  const NEW_SESSION = 'OpaqueRef:new-session'

  // the first `failedLogins` logins fail with `loginError`, `onFailedLogin` is
  // called on each of them, while the session is being reopened
  const stubXapi = (xapi, { failedLogins, loginError = connError('ECONNRESET'), onFailedLogin = () => {} }) => {
    const state = { logins: 0 }
    xapi._sessionId = OLD_SESSION
    // do not slow the tests down with the delay between the login attempts
    xapi._sessionOpenRetryOptions = { ...xapi._sessionOpenRetryOptions, delay: 0 }
    xapi._probeHost = async hostname => hostname
    xapi._call = async (method, args) => {
      switch (method) {
        case 'session.login_with_password':
          if (++state.logins <= failedLogins) {
            await onFailedLogin()
            throw loginError
          }
          return NEW_SESSION
        case 'pool.get_all_records':
          return { 'OpaqueRef:pool': { uuid: 'pool-1', master: 'OpaqueRef:master', other_config: {} } }
        case 'host.get_all_records':
          return {}
        case 'system.listMethods':
          return []
        default:
          // any other call needs a valid session
          if (args[0] !== NEW_SESSION) {
            throw new XapiError('SESSION_INVALID', [args[0]])
          }
          return 'result'
      }
    }
    return state
  }

  t.test('retries the login when the connection is reset', async t => {
    const xapi = makeXapi()
    stubXapi(xapi, { failedLogins: 1 })

    await xapi._failoverToSurvivor()

    t.equal(xapi._sessionId, NEW_SESSION)
  })

  t.test('does not retry a timeout, which would delay the failover to the other members', async t => {
    const xapi = makeXapi()
    const state = stubXapi(xapi, { failedLogins: Infinity, loginError: connError('ETIMEDOUT') })

    await t.rejects(xapi._failoverToSurvivor(), { code: 'ETIMEDOUT' })

    t.equal(state.logins, 1)
  })

  t.test('gives up after 3 logins when the connection keeps being refused', async t => {
    const xapi = makeXapi()
    const state = stubXapi(xapi, { failedLogins: Infinity, loginError: connError('ECONNREFUSED') })

    await t.rejects(xapi._failoverToSurvivor(), { code: 'ECONNREFUSED' })

    t.equal(state.logins, 3)
  })

  // `fetch` (undici) reports the socket error as the `cause` of a generic error
  t.test('retries the login when the socket error is wrapped in the cause', async t => {
    const xapi = makeXapi()
    const loginError = new TypeError('fetch failed', { cause: connError('UND_ERR_SOCKET') })
    const state = stubXapi(xapi, { failedLogins: 1, loginError })

    await xapi._failoverToSurvivor()

    t.equal(state.logins, 2)
    t.equal(xapi._sessionId, NEW_SESSION)
  })

  t.test('retries the login on the master when the host is a slave', async t => {
    const NEW_MASTER = '192.168.1.2'
    const xapi = makeXapi()
    const state = stubXapi(xapi, { failedLogins: 1, loginError: new XapiError('HOST_IS_SLAVE', [NEW_MASTER]) })

    await xapi._failoverToSurvivor()

    t.equal(state.logins, 2)
    t.equal(xapi._url.hostname, NEW_MASTER)
    t.equal(xapi._sessionId, NEW_SESSION)
  })

  t.test('fails the calls made meanwhile with a no-session error', async t => {
    const xapi = makeXapi()
    const errors = []
    stubXapi(xapi, {
      failedLogins: 1,
      onFailedLogin: () => xapi.call('VM.start', 'OpaqueRef:vm', false, false).catch(error => errors.push(error)),
    })

    await xapi._failoverToSurvivor()

    t.equal(errors.length, 1)
    t.equal(errors[0].code, NO_SESSION_ERROR_CODE)
    t.equal(await xapi.call('VM.start', 'OpaqueRef:vm', false, false), 'result', 'calls work once the session is back')
  })

  t.end()
})
