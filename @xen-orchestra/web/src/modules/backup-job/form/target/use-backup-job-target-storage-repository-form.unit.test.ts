import {
  type BackupJobReplicaDistribution,
  type BackupJobTargetStorageRepositoryFormData,
  useBackupJobTargetStorageRepositoryForm,
} from '@/modules/backup-job/form/target/use-backup-job-target-storage-repository-form.ts'
import type { BackupJobScopeType } from '@/modules/backup-job/types/backup-job-form.type.ts'
import type { FrontXoPool } from '@/modules/pool/remote-resources/use-xo-pool-collection.ts'
import type { FrontXoSr } from '@/modules/storage-repository/remote-resources/use-xo-sr-collection.ts'
import { createBackupJobTargetStorageRepositoryFormData } from '@/test/backup-job-form-data.ts'
import { createPool } from '@/test/create-pool.ts'
import { createSr } from '@/test/create-sr.ts'
import { itIsInvalid, itIsValid, itLabels } from '@/test/form-cases.ts'
import { t } from '@/test/i18n.ts'
import { mockXoCollections, xoCollectionsMock } from '@/test/mock-xo-collections.ts'
import { mountFormComposable } from '@/test/mount-composable.ts'
import { dangerMessage } from '@core-test/field-messages.ts'
import { ref } from 'vue'

const POOL_ID = 'pool-1' as FrontXoPool['id']

const LOCAL_SR = createSr({ id: 'sr-local' as FrontXoSr['id'], name_label: 'Local storage', $pool: POOL_ID })
const NFS_SR = createSr({ id: 'sr-nfs' as FrontXoSr['id'], name_label: 'NFS storage', SR_type: 'nfs' })
const ISO_SR = createSr({ id: 'sr-iso' as FrontXoSr['id'], name_label: 'ISO library', content_type: 'iso' })

mockXoCollections('sr', 'pool', 'pbd', 'host')

beforeEach(() => {
  xoCollectionsMock.srs.value = [LOCAL_SR, NFS_SR, ISO_SR]
  xoCollectionsMock.pools.value = [createPool({ id: POOL_ID, name_label: 'Main pool' })]
})

function mountStorageRepositoryForm(formData: Partial<BackupJobTargetStorageRepositoryFormData> = {}, isActive = true) {
  return mountFormComposable(
    data => useBackupJobTargetStorageRepositoryForm(data, ref(isActive)),
    createBackupJobTargetStorageRepositoryFormData(formData)
  )
}

describe('availableStorageRepositories', () => {
  it('offers the writable SRs only', () => {
    const form = mountStorageRepositoryForm()

    expect(form.availableStorageRepositories.map(sr => sr.id)).toEqual([LOCAL_SR.id, NFS_SR.id])
  })
})

describe('matchedStorageRepositories', () => {
  it('matches no SR without query', () => {
    const form = mountStorageRepositoryForm()

    expect(form.matchedStorageRepositories).toEqual([])
  })

  it('matches the SRs by their type, as the backups resolve it', () => {
    const form = mountStorageRepositoryForm({ storageRepositoryFilter: 'type:nfs' })

    expect(form.matchedStorageRepositories.map(sr => sr.id)).toEqual([NFS_SR.id])
  })

  it('matches nothing on a property unknown to the backups', () => {
    const form = mountStorageRepositoryForm({ storageRepositoryFilter: 'SR_type:nfs' })

    expect(form.matchedStorageRepositories).toEqual([])
  })
})

describe('validate', () => {
  itIsValid([
    { name: 'accepts every SR', mountForm: () => mountStorageRepositoryForm() },
    {
      name: 'accepts a query matching an SR',
      mountForm: () =>
        mountStorageRepositoryForm({ storageRepositoryScopeType: 'smart', storageRepositoryFilter: 'type:nfs' }),
    },
    {
      name: 'ignores the SRs when they are not a storage target',
      mountForm: () =>
        mountStorageRepositoryForm({ storageRepositoryScopeType: 'manual', copyRetention: undefined }, false),
    },
  ])

  itIsInvalid([
    {
      name: 'requires at least one manually selected SR',
      mountForm: () => mountStorageRepositoryForm({ storageRepositoryScopeType: 'manual' }),
      errors: { storageRepositoryIds: dangerMessage(t('select-at-least-one-storage-repository')) },
    },
    {
      name: 'requires the query of a dynamic selection',
      mountForm: () => mountStorageRepositoryForm({ storageRepositoryScopeType: 'smart' }),
      errors: { storageRepositoryFilter: dangerMessage(t('query-required')) },
    },
    {
      name: 'requires a query matching at least one SR',
      mountForm: () =>
        mountStorageRepositoryForm({
          storageRepositoryScopeType: 'smart',
          storageRepositoryFilter: 'name_label:unknown',
        }),
      errors: { storageRepositoryFilter: dangerMessage(t('query-matches-no-storage-repository')) },
    },
    {
      name: 'requires the minimum replicas to retain',
      mountForm: () => mountStorageRepositoryForm({ copyRetention: undefined }),
      errors: { copyRetention: dangerMessage(t('minimum-replicas-to-retain-mandatory')) },
    },
    {
      name: 'requires at least 1 replica to retain',
      mountForm: () => mountStorageRepositoryForm({ copyRetention: 0 }),
      errors: { copyRetention: dangerMessage(t('must-be-at-least-n', { n: 1 })) },
    },
  ])
})

describe('getScopeTypeLabel', () => {
  itLabels(mountStorageRepositoryForm, (form, scopeType: BackupJobScopeType) => form.getScopeTypeLabel(scopeType), [
    ['all', t('all-objects-srs')],
  ])
})

describe('getDistributionLabel', () => {
  itLabels(
    mountStorageRepositoryForm,
    (form, distribution: BackupJobReplicaDistribution) => form.getDistributionLabel(distribution),
    [
      ['every', t('store-replicas-on-every-storage-repository')],
      ['distribute', t('distribute-replicas-across-storage-repositories')],
    ]
  )
})
