import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { OBFUSCATED_VALUE } from '@vates/obfuscate'

import Subjects from './subjects.mjs'

// `_users` is normally created on the `core started` hook, backed by Redis
const createSubjects = storedUser => {
  const updates = []
  const subjects = new Subjects({ hooks: { on() {} } })
  subjects._users = {
    first: async id => (id === storedUser.id ? structuredClone(storedUser) : undefined),
    update: async user => {
      updates.push(user)
    },
  }
  return { subjects, updates }
}

const storedUser = {
  id: 'user-1',
  email: 'alice',
  preferences: { otp: 'SECRET', xsCredentials: { apikey: 'api-key', username: 'root' } },
}

describe('Subjects.updateUser', () => {
  it('restores the obfuscated preferences sent back by the client', async () => {
    const { subjects, updates } = createSubjects(storedUser)

    await subjects.updateUser('user-1', {
      preferences: { xsCredentials: { apikey: OBFUSCATED_VALUE, username: 'admin' } },
    })

    assert.deepEqual(updates[0].preferences, {
      otp: 'SECRET',
      xsCredentials: { apikey: 'api-key', username: 'admin' },
    })
  })

  it('stores the preferences that are not obfuscated', async () => {
    const { subjects, updates } = createSubjects(storedUser)

    await subjects.updateUser('user-1', {
      preferences: { xsCredentials: { apikey: 'new-api-key', username: 'root' } },
    })

    assert.deepEqual(updates[0].preferences, {
      otp: 'SECRET',
      xsCredentials: { apikey: 'new-api-key', username: 'root' },
    })
  })
})
