import { useXoBackupJobTargets } from '@/modules/backup-job/composables/use-xo-backup-job-targets.composable.ts'
import type {
  FrontAnyXoBackupJob,
  FrontXoVmBackupJob,
} from '@/modules/backup-job/remote-resources/use-xo-backup-job-collection.ts'
import type { FrontXoBackupRepository } from '@/modules/backup-repository/remote-resources/use-xo-backup-repository-collection.ts'
import type { FrontXoSr } from '@/modules/storage-repository/remote-resources/use-xo-sr-collection.ts'
import { createMetadataBackupJob, createVmBackupJob } from '@/test/create-backup-job.ts'
import { createBr } from '@/test/create-br.ts'
import { createSr } from '@/test/create-sr.ts'
import { backupJobFormCollectionsMock, mockBackupJobFormCollections } from '@/test/mock-backup-job-form-collections.ts'
import { xoCollectionsMock } from '@/test/mock-xo-collections.ts'
import { mountComposable } from '@/test/mount-composable.ts'

mockBackupJobFormCollections()

const mainBr = createBr({ id: 'br-main' as FrontXoBackupRepository['id'], name: 'Main BR' })
const otherBr = createBr({ id: 'br-other' as FrontXoBackupRepository['id'], name: 'Other BR' })
const disabledBr = createBr({ id: 'br-disabled' as FrontXoBackupRepository['id'], enabled: false })

const localSr = createSr({ id: 'sr-local' as FrontXoSr['id'], name_label: 'Local SR' })
const nfsSr = createSr({ id: 'sr-nfs' as FrontXoSr['id'], name_label: 'NFS SR' })
const isoSr = createSr({ id: 'sr-iso' as FrontXoSr['id'], name_label: 'ISO SR', content_type: 'iso' })

beforeEach(() => {
  backupJobFormCollectionsMock.reset()
  backupJobFormCollectionsMock.backupRepositories.value = [mainBr, otherBr, disabledBr]
  xoCollectionsMock.srs.value = [localSr, nfsSr, isoSr]
})

function mountTargets(backupJob: FrontAnyXoBackupJob | undefined) {
  return mountComposable(() => useXoBackupJobTargets(backupJob)).wrapper.vm
}

function asExpression<TValue>(expression: string) {
  return expression as unknown as TValue
}

describe('without backup job', () => {
  it('has no target and no expression', () => {
    const result = mountTargets(undefined)

    expect(result.backupRepositoryTargets).toEqual([])
    expect(result.storageRepositoryTargets).toEqual([])
    expect(result.backupRepositoryExpression).toBeUndefined()
    expect(result.storageRepositoryExpression).toBeUndefined()
  })
})

describe('manual targets', () => {
  it('gives the backup repositories and the storage repositories of the backup job', () => {
    const result = mountTargets(
      createVmBackupJob({
        remotes: { id: { __or: [mainBr.id, otherBr.id] } },
        srs: { id: nfsSr.id },
      })
    )

    expect(result.backupRepositoryTargets).toEqual([mainBr, otherBr])
    expect(result.storageRepositoryTargets).toEqual([nfsSr])
  })

  it('has no expression', () => {
    const result = mountTargets(createVmBackupJob({ remotes: { id: mainBr.id }, srs: { id: nfsSr.id } }))

    expect(result.backupRepositoryExpression).toBeUndefined()
    expect(result.storageRepositoryExpression).toBeUndefined()
  })

  it('has no storage repository when the backup job has none', () => {
    expect(mountTargets(createVmBackupJob({ srs: undefined })).storageRepositoryTargets).toEqual([])
  })
})

describe('targets of an expression', () => {
  function mountDynamicJob(remotes: string, srs?: string, proxy?: FrontXoVmBackupJob['proxy']) {
    return mountTargets(
      createVmBackupJob({
        remotes: asExpression<FrontXoVmBackupJob['remotes']>(remotes),
        srs: srs === undefined ? undefined : asExpression<FrontXoVmBackupJob['srs']>(srs),
        proxy,
      })
    )
  }

  it('targets every enabled backup repository', () => {
    const result = mountDynamicJob('*')

    expect(result.backupRepositoryTargets).toEqual([mainBr, otherBr])
    expect(result.backupRepositoryExpression).toBe('*')
  })

  it('targets the backup repositories matching the query, shown without its context', () => {
    const result = mountDynamicJob('backupRepository:(name:Main)')

    expect(result.backupRepositoryTargets).toEqual([mainBr])
    expect(result.backupRepositoryExpression).toBe('name:Main')
  })

  it('only targets the backup repositories of the proxy of the backup job', () => {
    const proxy = 'proxy-1' as FrontXoVmBackupJob['proxy']
    const proxyBr = createBr({ id: 'br-proxy' as FrontXoBackupRepository['id'], proxy })
    backupJobFormCollectionsMock.backupRepositories.value = [mainBr, proxyBr]

    expect(mountDynamicJob('*', undefined, proxy).backupRepositoryTargets).toEqual([proxyBr])
  })

  it('targets every writable storage repository', () => {
    const result = mountDynamicJob('*', '*')

    expect(result.storageRepositoryTargets).toEqual([localSr, nfsSr])
    expect(result.storageRepositoryExpression).toBe('*')
  })

  it('targets the storage repositories matching the query, shown without its context', () => {
    const result = mountDynamicJob('*', 'sr:(name_label:NFS)')

    expect(result.storageRepositoryTargets).toEqual([nfsSr])
    expect(result.storageRepositoryExpression).toBe('name_label:NFS')
  })
})

describe('backup job that is not a VM backup', () => {
  it('has no storage repository target nor expression', () => {
    const result = mountTargets(createMetadataBackupJob({ remotes: { id: mainBr.id } }))

    expect(result.backupRepositoryTargets).toEqual([mainBr])
    expect(result.storageRepositoryTargets).toEqual([])
    expect(result.storageRepositoryExpression).toBeUndefined()
  })
})
