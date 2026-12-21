import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { Request, Response } from 'express'

import { ApiError } from '../helpers/error.helper.mjs'
import { rejectCrossSiteMutation } from './csrf.middleware.mjs'

const run = (
  method: string,
  opts: { authType?: 'token' | 'basic'; headers?: Request['headers']; hostname?: string }
) => {
  // `hostname` as express gives it: `Host` or `X-Forwarded-Host`, without the port
  const req = { method, headers: opts.headers ?? {}, hostname: opts.hostname } as Request
  const res = { locals: { authType: 'authType' in opts ? opts.authType : 'token' } } as unknown as Response
  let next: unknown

  rejectCrossSiteMutation(req, res, (err?: unknown) => {
    next = err
  })
  return next
}

const UNSAFE = ['POST', 'PUT', 'PATCH', 'DELETE']

describe('rejectCrossSiteMutation', () => {
  describe('lets through', () => {
    it('a safe method, even cross-site with a cookie', () => {
      assert.equal(run('GET', { headers: { 'sec-fetch-site': 'cross-site' } }), undefined)
    })
    it('a WebSocket upgrade with a cookie + Origin matches the host', () => {
      assert.equal(
        run('GET', { hostname: 'xo.example.com', headers: { upgrade: 'websocket', origin: 'https://xo.example.com' } }),
        undefined
      )
    })
    it('a WebSocket upgrade authenticated by basic + no metadata (ws, curl)', () => {
      assert.equal(run('GET', { authType: 'basic', headers: { upgrade: 'websocket' } }), undefined)
    })
    it('a WebSocket upgrade with a cookie + Sec-Fetch-Site same-origin', () => {
      assert.equal(run('GET', { headers: { upgrade: 'websocket', 'sec-fetch-site': 'same-origin' } }), undefined)
    })

    for (const method of UNSAFE) {
      it(`${method} authenticated by basic, even cross-site`, () => {
        assert.equal(run(method, { authType: 'basic', headers: { 'sec-fetch-site': 'cross-site' } }), undefined)
      })
      it(`${method} unauthenticated, even cross-site`, () => {
        assert.equal(run(method, { authType: undefined, headers: { 'sec-fetch-site': 'cross-site' } }), undefined)
      })
      it(`${method} cookie + Sec-Fetch-Site same-origin`, () => {
        assert.equal(run(method, { headers: { 'sec-fetch-site': 'same-origin' } }), undefined)
      })
      it(`${method} cookie + Sec-Fetch-Site none`, () => {
        assert.equal(run(method, { headers: { 'sec-fetch-site': 'none' } }), undefined)
      })
      it(`${method} cookie + no metadata (xo-cli, curl)`, () => {
        assert.equal(run(method, { headers: {} }), undefined)
      })
      it(`${method} cookie + Origin matches the host`, () => {
        assert.equal(
          run(method, { hostname: 'xo.example.com', headers: { origin: 'https://xo.example.com' } }),
          undefined
        )
      })
      it(`${method} cookie + Origin with a port dropped by the reverse proxy (nginx \`Host $host\`)`, () => {
        assert.equal(
          run(method, { hostname: 'xo.example.com', headers: { origin: 'https://xo.example.com:8443' } }),
          undefined
        )
      })
      it(`${method} cookie: Sec-Fetch-Site wins over a mismatching Origin`, () => {
        assert.equal(
          run(method, {
            hostname: 'xo.example.com',
            headers: { 'sec-fetch-site': 'same-origin', origin: 'https://evil.com' },
          }),
          undefined
        )
      })
    }
  })

  describe('rejects (403)', () => {
    const assertRejected = (error: unknown) => {
      assert.ok(error instanceof ApiError)
      assert.equal((error as ApiError).status, 403)
    }

    for (const method of UNSAFE) {
      it(`${method} cookie + Sec-Fetch-Site cross-site`, () => {
        assertRejected(run(method, { headers: { 'sec-fetch-site': 'cross-site' } }))
      })
      it(`${method} cookie + Sec-Fetch-Site same-site (e.g. another subdomain)`, () => {
        assertRejected(run(method, { headers: { 'sec-fetch-site': 'same-site' } }))
      })
      it(`${method} cookie + Origin of another host`, () => {
        assertRejected(run(method, { hostname: 'xo.example.com', headers: { origin: 'https://evil.com' } }))
      })
      it(`${method} cookie + malformed Origin (fail closed)`, () => {
        assertRejected(run(method, { hostname: 'xo.example.com', headers: { origin: 'null' } }))
      })
    }

    it('a WebSocket upgrade with a cookie + Sec-Fetch-Site cross-site', () => {
      assertRejected(run('GET', { headers: { upgrade: 'websocket', 'sec-fetch-site': 'cross-site' } }))
    })
    it('a WebSocket upgrade with a cookie + Sec-Fetch-Site same-site (e.g. another subdomain)', () => {
      assertRejected(run('GET', { headers: { upgrade: 'websocket', 'sec-fetch-site': 'same-site' } }))
    })
    it('a WebSocket upgrade authenticated by basic + Origin of another host (cached credentials)', () => {
      assertRejected(
        run('GET', {
          authType: 'basic',
          hostname: 'xo.example.com',
          headers: { upgrade: 'websocket', origin: 'https://evil.com' },
        })
      )
    })
  })
})
