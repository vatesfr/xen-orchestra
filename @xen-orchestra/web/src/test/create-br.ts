import type { EditBackupRepositoryPayload } from '@/modules/backup-repository/jobs/xo-backup-repository-edit.job.ts'
import type { FrontXoBackupRepository } from '@/modules/backup-repository/remote-resources/use-xo-backup-repository-collection.ts'
import { PROXY_ID } from '@/test/create-proxy.ts'

/**
 * Builds a fully-populated FrontXoBackupRepository for use in tests. Pass overrides to
 * tweak only the fields relevant to the case under test.
 */
export function createBr(overrides: Partial<FrontXoBackupRepository> = {}): FrontXoBackupRepository {
  return {
    id: 'backup-repository-123' as FrontXoBackupRepository['id'],
    name: 'Test backup repository',
    enabled: true,
    error: undefined,
    url: 'nfs://192.168.100.225:/media/nfs',
    proxy: undefined,
    benchmarks: [],
    options: undefined,
    ...overrides,
  }
}

// What the edit drawer of a repository confirms; pass `overrides` to tweak only the fields of the case
export function createEditBrPayload(overrides: Partial<EditBackupRepositoryPayload> = {}): EditBackupRepositoryPayload {
  return { name: 'My repository', url: 'nfs://192.168.1.10:/exports/backups', options: null, proxy: null, ...overrides }
}

// Two repositories told apart by their id, `backup-repository-1` and `backup-repository-2`
export function createTwoBrs() {
  return [1, 2].map(index => createBr({ id: `backup-repository-${index}` as FrontXoBackupRepository['id'] })) as [
    FrontXoBackupRepository,
    FrontXoBackupRepository,
  ]
}

// A repository reached through the proxy of `createProxy()`
export const PROXY_BR = createBr({ id: 'br-proxy' as FrontXoBackupRepository['id'], proxy: PROXY_ID })
