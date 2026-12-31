import assert from 'node:assert/strict'
import { after, before, describe, it } from 'node:test'
import { request } from 'node:https'
import { genSelfSignedCert } from '@xen-orchestra/self-signed'

import { createFakeProxy } from './fake-proxy.mjs'

describe('createFakeProxy()', () => {
  // as returned by the REST API of the exporting XO
  const vmArchive = {
    id: 'br-1//xo-vm-backups/vm-uuid/20261209T112012Z.json',
    backupRepository: 'br-1',
    type: 'xo-vm-backup',
    vm: { uuid: 'vm-uuid', name_label: 'my VM' },
  }
  const xoConfigArchive = {
    id: 'br-1/xo-config-backups/schedule-id/20261209T112012Z',
    backupRepository: 'br-1',
    type: 'xo-config-backup',
  }
  const poolMetadataArchive = {
    id: 'br-1/xo-pool-metadata-backups/schedule-id/pool-uuid/20261209T112012Z',
    backupRepository: 'br-1',
    type: 'xo-pool-metadata-backup',
  }

  let fakeProxy
  before(async () => {
    fakeProxy = await createFakeProxy([vmArchive, xoConfigArchive, poolMetadataArchive], await genSelfSignedCert())
  })
  after(() => fakeProxy.close())

  // like xo-server: JSON-RPC over HTTPS, the certificate is not checked
  const call = (method, params) =>
    new Promise((resolve, reject) => {
      request(
        `https://${fakeProxy.address}/api/v1`,
        { method: 'POST', rejectUnauthorized: false, signal: AbortSignal.timeout(10e3) },
        res => {
          let body = ''
          res.on('data', chunk => (body += chunk))
          res.on('end', () => resolve({ contentType: res.headers['content-type'], ...JSON.parse(body) }))
          res.on('error', reject)
        }
      )
        .on('error', reject)
        .end(JSON.stringify({ jsonrpc: '2.0', id: 0, method, params }))
    })
  const remotes = { 'br-1': { url: 'file:///customer' }, 'br-2': { url: 'file:///other' } }

  it('lists the VM backups by VM, with the ids a proxy returns', async () => {
    const { contentType, result } = await call('backup.listVmBackups', { remotes })

    assert.equal(contentType, 'application/json')
    assert.deepEqual(result, {
      'br-1': { 'vm-uuid': [{ ...vmArchive, id: '/xo-vm-backups/vm-uuid/20261209T112012Z.json' }] },
      'br-2': {},
    })
  })

  it('lists the XO config backups', async () => {
    assert.deepEqual((await call('backup.listXoMetadataBackups', { remotes })).result, {
      'br-1': [{ ...xoConfigArchive, id: '/xo-config-backups/schedule-id/20261209T112012Z' }],
      'br-2': [],
    })
  })

  it('lists the pool metadata backups by pool', async () => {
    assert.deepEqual((await call('backup.listPoolMetadataBackups', { remotes })).result, {
      'br-1': {
        'pool-uuid': [
          { ...poolMetadataArchive, id: '/xo-pool-metadata-backups/schedule-id/pool-uuid/20261209T112012Z' },
        ],
      },
      'br-2': {},
    })
  })

  it('rejects the other methods like a proxy which does not know them', async () => {
    assert.equal((await call('backup.deleteVmBackups', { remotes })).error.code, -32601)
  })
})
