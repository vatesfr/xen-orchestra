import '../logSetup.js'
import assert from 'node:assert/strict'
import { after, before, describe, it } from 'node:test'
import { isDeepStrictEqual } from 'node:util'
import { createLogger } from '@xen-orchestra/log'

import { RestApiClient } from '../client/restApiClient.js'
import { xoConnection } from '../client/xoLibClient.js'
import { createTestUser, deleteTestUser } from '../utils/aclUtils.js'
import { delay, getRequiredEnv } from '../utils/index.js'

const log = createLogger('xo:qa-test:network')

const BASE = '/rest/v0'

// every network this suite creates carries this prefix, so a run that died before its after() hook
// can be cleaned up by the next one
const NETWORK_PREFIX = 'qa-network-patch-'

const newRestClient = async ({ username, password }) => {
  const client = new RestApiClient({ xoUrl: getRequiredEnv('HOSTNAME'), username, password })
  await client.connect()
  return client
}

const rejectsWithStatus = (promise, status) =>
  assert.rejects(promise, error => {
    assert.equal(error.status, status, `expected HTTP ${status}, got ${error.message} ${error.body ?? ''}`)
    return true
  })

describe('REST API — PATCH /networks/{id}', () => {
  let admin
  /** JSON-RPC admin connection, for the throwaway user */
  let xo
  let poolId
  let networkId
  let networkPath

  const getNetwork = () => admin.get(`${networkPath}?fields=*`)

  // a PATCH answers once XAPI has applied it, but GET reads XO's object cache, which only follows the XAPI
  // event a moment later: read until the network shows the expected fields
  const waitForNetwork = async expected => {
    const deadline = Date.now() + 10_000
    for (;;) {
      const network = await getNetwork()
      const current = Object.fromEntries(Object.keys(expected).map(key => [key, network[key]]))
      if (isDeepStrictEqual(current, expected) || Date.now() > deadline) {
        assert.deepEqual(current, expected)
        return network
      }
      await delay(250)
    }
  }

  before(async () => {
    const credentials = { username: getRequiredEnv('USERNAME'), password: getRequiredEnv('PASSWORD') }
    admin = await newRestClient(credentials)
    xo = await xoConnection({ xoUrl: getRequiredEnv('HOSTNAME'), ...credentials })

    const referenceVmId = getRequiredEnv('REFERENCE_VM_ID')
    poolId = (await admin.get(`${BASE}/vms/${referenceVmId}?fields=$pool`)).$pool
    assert.notEqual(poolId, undefined, `REFERENCE_VM_ID ${referenceVmId} has no pool`)

    // an after() hook does not run when its before() threw: networks left by such a run are deleted here
    const leftovers = (await admin.get(`${BASE}/networks?fields=id,name_label`)).filter(({ name_label }) =>
      name_label.startsWith(NETWORK_PREFIX)
    )
    for (const { id } of leftovers) {
      log.warn('deleting a network left by a previous run', { id })
      await admin.delete(`${BASE}/networks/${id}`)
    }

    // an internal network: no PIF, so an MTU change replugs nothing on the pool's hosts
    ;({ id: networkId } = await admin.post(`${BASE}/pools/${poolId}/actions/create_internal_network?sync=true`, {
      name_label: `${NETWORK_PREFIX}${Date.now()}`,
      name_description: 'created by the qa-test network suite',
      MTU: 1500,
    }))
    networkPath = `${BASE}/networks/${networkId}`
    log.debug('created test network', { networkId, poolId })
  })

  after(async () => {
    if (networkId !== undefined) {
      try {
        await admin.delete(networkPath)
      } catch (error) {
        log.warn('failed to delete the test network', { error, networkId })
      }
    }
    await xo?.close()
  })

  it('creates a network from the field names PATCH uses', async () => {
    const network = await getNetwork()
    assert.ok(network.name_label.startsWith(NETWORK_PREFIX))
    assert.equal(network.name_description, 'created by the qa-test network suite')
    assert.equal(network.MTU, 1500)
  })

  it('refuses a create body giving both spellings of the name', async () => {
    const name = `${NETWORK_PREFIX}both-${Date.now()}`
    await rejectsWithStatus(
      admin.post(`${BASE}/pools/${poolId}/actions/create_internal_network?sync=true`, { name, name_label: name }),
      422
    )
  })

  it('updates the name and the description', async () => {
    const name_label = `${NETWORK_PREFIX}renamed-${Date.now()}`
    await admin.patch(networkPath, { name_label, name_description: 'renamed by PATCH' })
    await waitForNetwork({ name_label, name_description: 'renamed by PATCH' })
  })

  it('updates automatic and defaultIsLocked, both ways', async () => {
    await admin.patch(networkPath, { automatic: true, defaultIsLocked: true })
    await waitForNetwork({ automatic: true, defaultIsLocked: true })

    await admin.patch(networkPath, { automatic: false, defaultIsLocked: false })
    await waitForNetwork({ automatic: false, defaultIsLocked: false })
  })

  it('changes the MTU', async () => {
    await admin.post(`${networkPath}/actions/change_mtu?sync=true`, { MTU: 9000 })
    await waitForNetwork({ MTU: 9000 })
  })

  it('refuses an MTU below 68 or not an integer, and keeps the current one', async () => {
    await rejectsWithStatus(admin.post(`${networkPath}/actions/change_mtu?sync=true`, { MTU: 67 }), 422)
    await rejectsWithStatus(admin.post(`${networkPath}/actions/change_mtu?sync=true`, { MTU: 1450.5 }), 422)
    assert.equal((await getNetwork()).MTU, 9000)
  })

  it('swaps the NBD purposes: enabling one removes the other', async () => {
    await admin.patch(networkPath, { nbd: true })
    await waitForNetwork({ nbd: true, insecureNbd: false })

    await admin.patch(networkPath, { insecureNbd: true })
    await waitForNetwork({ nbd: false, insecureNbd: true })
  })

  it('refuses nbd and insecureNbd together, and changes nothing', async () => {
    await rejectsWithStatus(admin.patch(networkPath, { nbd: true, insecureNbd: true }), 422)

    const network = await getNetwork()
    assert.equal(network.nbd, false)
    assert.equal(network.insecureNbd, true)
  })

  it('answers 404 for an unknown network', async () => {
    await rejectsWithStatus(
      admin.patch(`${BASE}/networks/00000000-0000-0000-0000-000000000000`, { name_label: 'nope' }),
      404
    )
  })

  describe('as a user whose role grants update:name_label and update:nbd on this network', () => {
    let testUser
    let roleId
    let user

    before(async () => {
      testUser = await createTestUser(xo)
      const selector = `id:${networkId}`
      ;({ id: roleId } = await admin.post(`${BASE}/acl-roles`, {
        name: `${NETWORK_PREFIX}role-${Date.now()}`,
        privileges: [
          { resource: 'network', action: 'update:name_label', effect: 'allow', selector },
          { resource: 'network', action: 'update:nbd', effect: 'allow', selector },
        ],
      }))
      await admin.put(`${BASE}/acl-roles/${roleId}/users/${testUser.id}`)
      user = await newRestClient({ username: testUser.email, password: testUser.password })
    })

    after(async () => {
      if (roleId !== undefined) {
        try {
          await admin.delete(`${BASE}/acl-roles/${roleId}`)
        } catch (error) {
          log.warn('failed to delete the test role', { error, roleId })
        }
      }
      if (testUser !== undefined) {
        await deleteTestUser(xo, testUser.id)
      }
    })

    it('can rename the network', async () => {
      const name_label = `${NETWORK_PREFIX}by-user-${Date.now()}`
      await user.patch(networkPath, { name_label })
      await waitForNetwork({ name_label })
    })

    it('cannot change the MTU', async () => {
      await rejectsWithStatus(user.post(`${networkPath}/actions/change_mtu?sync=true`, { MTU: 1500 }), 403)
      assert.equal((await getNetwork()).MTU, 9000)
    })

    // nbd: true also removes the insecure_nbd purpose, which update:nbd alone does not cover
    it('cannot enable nbd without update:insecureNbd', async () => {
      await rejectsWithStatus(user.patch(networkPath, { nbd: true }), 403)

      const network = await getNetwork()
      assert.equal(network.nbd, false)
      assert.equal(network.insecureNbd, true)
    })
  })
})
