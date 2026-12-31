import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { ENABLED_AT_CUSTOMER, NO_PROXY_AT_CUSTOMER, neutralizeConfig } from './config.mjs'

describe('neutralizeConfig()', () => {
  const currentUser = { id: 'admin-id', email: 'admin@admin.net' }
  const urlsByPool = new Map([['pool-1', 'http://127.0.0.1:1234']])
  const neutralize = config => neutralizeConfig(config, { currentUser, urlsByPool })

  it('disables schedules and backup repositories', () => {
    assert.deepEqual(neutralize({ schedules: [{ id: 's', enabled: false }], remotes: [{ id: 'r', enabled: true }] }), {
      schedules: [{ id: 's', enabled: false }],
      remotes: [{ id: 'r', enabled: false }],
    })
  })

  it('marks the names of the schedules enabled by the customer', () => {
    assert.deepEqual(neutralize({ schedules: [{ id: 's', name: 'daily', enabled: true }] }).schedules, [
      { id: 's', name: ENABLED_AT_CUSTOMER + 'daily', enabled: false },
    ])
  })

  it('drops proxies and plugin configurations', () => {
    assert.deepEqual(
      neutralize({ proxies: [{ id: 'p' }], plugins: [{ id: 'p', autoload: true, configuration: {} }] }),
      {
        plugins: [{ id: 'p', autoload: true }],
      }
    )
  })

  describe('with a fake proxy serving the backup archives', () => {
    const archivesProxy = { id: 'fake', address: '127.0.0.1:1234', backupRepositoryIds: new Set(['a', 'b', 'c']) }
    const { proxies, remotes } = neutralizeConfig(
      {
        proxies: [{ id: 'p', name: 'site B', vmUuid: 'vm', authenticationToken: 'placeholder' }],
        remotes: [
          { id: 'a', enabled: true },
          { id: 'b', enabled: true, proxy: 'p' },
          { id: 'c', enabled: true, proxy: 'unknown' },
          { id: 'not listed', enabled: true, proxy: 'p' },
        ],
      },
      { archivesProxy, currentUser, urlsByPool }
    )

    it('enables the backup repositories it knows, attached to it unless they had a proxy', () => {
      assert.deepEqual(remotes, [
        { id: 'a', enabled: true, proxy: 'fake' },
        { id: 'b', enabled: true, proxy: 'p' },
        { id: 'c', enabled: true, proxy: 'fake' },
        { id: 'not listed', enabled: false, proxy: 'p' },
      ])
    })

    it('imports the proxies of the customer as other names of the fake proxy', () => {
      const fake = { address: '127.0.0.1:1234', authenticationToken: proxies[0].authenticationToken }
      assert.notEqual(fake.authenticationToken, 'placeholder')
      assert.deepEqual(proxies, [
        { id: 'fake', name: NO_PROXY_AT_CUSTOMER, ...fake },
        { id: 'p', name: 'site B', ...fake },
      ])
    })
  })

  it('points servers to the fake XAPIs, and disables the others', () => {
    const { xenServers } = neutralize({
      xenServers: [
        { id: 'a', poolId: 'pool-1', host: '10.0.0.1', poolMembersAddresses: ['10.0.0.2'], enabled: true },
        { id: 'b', poolId: 'pool-2', host: '10.0.0.3', enabled: true },
      ],
    })
    assert.deepEqual(xenServers, [
      { id: 'a', poolId: 'pool-1', host: 'http://127.0.0.1:1234', allowUnauthorized: true, enabled: true },
      { id: 'b', poolId: 'pool-2', host: '10.0.0.3', enabled: false },
    ])
  })

  it('keeps the current user over an imported one with the same id or email', () => {
    const users = [
      { id: 'admin-id', email: 'other' },
      { id: 'other', email: 'admin@admin.net' },
      { id: 'u', email: 'user' },
    ]
    assert.deepEqual(neutralize({ users }).users, [{ id: 'u', email: 'user' }])
  })
})
