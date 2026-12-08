import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { redactUrl } from './redact-url.helper.mjs'

describe('redactUrl()', () => {
  it('masks the id of an authentication token', () => {
    assert.equal(
      redactUrl(
        '/users/722d17b9-699b-49d2-8193-be1ac573d3de/authentication_tokens/N6Wp0SlQ3SI9s3aCXp4RkyN0pmEbFKnTqxFKGzWTY5k'
      ),
      '/users/722d17b9-699b-49d2-8193-be1ac573d3de/authentication_tokens/<redacted>'
    )
  })

  it('keeps the query string and the rest of the path', () => {
    assert.equal(
      redactUrl('/rest/v0/users/me/authentication_tokens/secret/extra?fields=id'),
      '/rest/v0/users/me/authentication_tokens/<redacted>/extra?fields=id'
    )
  })

  it('masks the id whatever the case of the path, as Express routes are case-insensitive', () => {
    assert.equal(
      redactUrl('/rest/v0/users/me/Authentication_Tokens/secret'),
      '/rest/v0/users/me/Authentication_Tokens/<redacted>'
    )
  })

  it('leaves other URLs untouched', () => {
    assert.equal(redactUrl('/users/me/authentication_tokens'), '/users/me/authentication_tokens')
    assert.equal(redactUrl('/vms?filter=power_state:Running'), '/vms?filter=power_state:Running')
  })
})
