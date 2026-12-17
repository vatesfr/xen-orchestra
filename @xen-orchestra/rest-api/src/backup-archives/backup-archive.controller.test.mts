import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { getArchiveIdsToCheckForDeletion } from './backup-archive.controller.mjs'
import type { AuthenticatedRequest } from '../helpers/helper.type.mjs'
import type { RestApi } from '../rest-api/rest-api.mjs'

const archiveId =
  '231264c3-af43-4ec0-a3be-394c5b1fdbfc//xo-vm-backups/6ef7c09e-677b-1e6f-0546-7ab30413c61c/20250801T080832Z.json'

function getIds(permission: 'admin' | 'none', body: unknown): string[] {
  const restApi = { getCurrentUser: () => ({ id: 'user-1', permission }) } as unknown as RestApi
  const req = { body } as AuthenticatedRequest
  return getArchiveIdsToCheckForDeletion({ req, restApi })
}

describe('getArchiveIdsToCheckForDeletion()', () => {
  it('checks the privileges of a non-admin user on every archive of the body', () => {
    assert.deepEqual(getIds('none', { ids: [archiveId] }), [archiveId])
  })

  it('checks nothing for a body that is not valid yet, which tsoa rejects afterwards', () => {
    for (const body of [undefined, {}, { ids: archiveId }, { ids: { 0: archiveId } }]) {
      assert.deepEqual(getIds('none', body), [])
    }
  })

  it('checks nothing for an administrator, who needs no privilege', () => {
    assert.deepEqual(getIds('admin', { ids: [archiveId] }), [])
  })
})
