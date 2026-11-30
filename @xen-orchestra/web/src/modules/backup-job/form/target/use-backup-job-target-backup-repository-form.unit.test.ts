import {
  type BackupJobBackupDistribution,
  type BackupJobTargetBackupRepositoryFormData,
  useBackupJobTargetBackupRepositoryForm,
} from '@/modules/backup-job/form/target/use-backup-job-target-backup-repository-form.ts'
import type { BackupJobScopeType } from '@/modules/backup-job/types/backup-job-form.type.ts'
import type { LongTermRetentionPeriod } from '@/modules/backup-job/utils/backup-job-long-term-retention.util.ts'
import type { FrontXoBackupRepository } from '@/modules/backup-repository/remote-resources/use-xo-backup-repository-collection.ts'
import type { FrontXoProxy } from '@/modules/proxy/remote-resources/use-xo-proxy-collection.ts'
import { createBackupJobTargetBackupRepositoryFormData } from '@/test/backup-job-form-data.ts'
import { createBr, PROXY_BR } from '@/test/create-br.ts'
import { createProxy, PROXY_ID } from '@/test/create-proxy.ts'
import { itIsInvalid, itIsValid, itLabels } from '@/test/form-cases.ts'
import { t } from '@/test/i18n.ts'
import {
  backupRepositoryCollectionMock,
  mockXoBackupRepositoryCollection,
} from '@/test/mock-xo-backup-repository-collection.ts'
import { mockXoProxyCollection, proxyCollectionMock } from '@/test/mock-xo-proxy-collection.ts'
import { mountFormComposable } from '@/test/mount-composable.ts'
import { dangerMessage } from '@core-test/field-messages.ts'
import { flushPromises } from '@vue/test-utils'
import { type Ref, ref } from 'vue'

const NFS_BR = createBr({ id: 'br-nfs' as FrontXoBackupRepository['id'], url: 'nfs://192.168.1.10:/exports' })
const LOCAL_BR = createBr({ id: 'br-local' as FrontXoBackupRepository['id'], url: 'file:///var/backups' })

mockXoProxyCollection()

mockXoBackupRepositoryCollection()

beforeEach(() => {
  proxyCollectionMock.proxies.value = [createProxy({ id: PROXY_ID })]
  backupRepositoryCollectionMock.backupRepositories.value = [NFS_BR, LOCAL_BR, PROXY_BR]
})

function mountBackupRepositoryForm(
  formData: Partial<BackupJobTargetBackupRepositoryFormData> = {},
  {
    isActive = true,
    hasRetentionStrategy = true,
    sourceBackupRepositoryId = undefined,
    proxy = ref(undefined),
  }: {
    isActive?: boolean
    hasRetentionStrategy?: boolean
    sourceBackupRepositoryId?: FrontXoBackupRepository['id']
    proxy?: Ref<FrontXoProxy['id'] | undefined>
  } = {}
) {
  return mountFormComposable(
    data =>
      useBackupJobTargetBackupRepositoryForm(
        data,
        ref(isActive),
        ref(hasRetentionStrategy),
        ref(sourceBackupRepositoryId),
        proxy
      ),
    createBackupJobTargetBackupRepositoryFormData(formData)
  )
}

describe('availableBackupRepositories', () => {
  it('offers every backup repository', () => {
    const form = mountBackupRepositoryForm()

    expect(form.availableBackupRepositories.map(br => br.id)).toEqual([NFS_BR.id, LOCAL_BR.id, PROXY_BR.id])
  })

  it('leaves out the source backup repository', () => {
    const form = mountBackupRepositoryForm({}, { sourceBackupRepositoryId: NFS_BR.id })

    expect(form.availableBackupRepositories.map(br => br.id)).toEqual([LOCAL_BR.id, PROXY_BR.id])
  })
})

describe('compatibleBackupRepositories', () => {
  it('keeps the backup repositories without proxy when no proxy is given', () => {
    const form = mountBackupRepositoryForm()

    expect(form.compatibleBackupRepositories.map(br => br.id)).toEqual([NFS_BR.id, LOCAL_BR.id])
  })

  it('keeps the backup repositories using the given proxy', () => {
    const form = mountBackupRepositoryForm({}, { proxy: ref(PROXY_ID) })

    expect(form.compatibleBackupRepositories.map(br => br.id)).toEqual([PROXY_BR.id])
  })
})

describe('matchedBackupRepositories', () => {
  it('matches the compatible backup repositories by type', () => {
    const form = mountBackupRepositoryForm({ backupRepositoryFilter: 'type:nfs' })

    expect(form.matchedBackupRepositories.map(br => br.id)).toEqual([NFS_BR.id])
  })
})

describe('formData', () => {
  it('drops the selected backup repositories which do not use the new proxy', async () => {
    const proxy = ref<FrontXoProxy['id']>()
    const form = mountBackupRepositoryForm({ backupRepositoryIds: [NFS_BR.id] }, { proxy })

    proxy.value = PROXY_ID
    await flushPromises()

    expect(form.formData.backupRepositoryIds).toEqual([])
  })
})

describe('bindings', () => {
  it('explains which backup repositories can be selected without target proxy', () => {
    const form = mountBackupRepositoryForm()

    expect(form.bindings.targetProxy.info).toBe(form.t('only-backup-repositories-without-proxy'))
  })

  it('explains which backup repositories can be selected with a target proxy', () => {
    const form = mountBackupRepositoryForm({ targetProxy: PROXY_ID })

    expect(form.bindings.targetProxy.info).toBe(form.t('only-backup-repositories-using-this-proxy'))
  })
})

describe('validate', () => {
  itIsValid([
    { name: 'accepts every backup repository', mountForm: () => mountBackupRepositoryForm() },
    {
      name: 'ignores the long term retention without retention strategy',
      mountForm: () => mountBackupRepositoryForm({ ltrWeeklyRetention: -1 }, { hasRetentionStrategy: false }),
    },
    {
      name: 'ignores the backup repositories when they are not a storage target',
      mountForm: () =>
        mountBackupRepositoryForm(
          { backupRepositoryScopeType: 'manual', exportRetention: undefined },
          { isActive: false }
        ),
    },
  ])

  itIsInvalid([
    {
      name: 'requires the minimum backups to retain',
      mountForm: () => mountBackupRepositoryForm({ exportRetention: undefined }),
      errors: { exportRetention: dangerMessage(t('minimum-backups-to-retain-mandatory')) },
    },
    {
      name: 'requires at least 1 backup to retain',
      mountForm: () => mountBackupRepositoryForm({ exportRetention: 0 }),
      errors: { exportRetention: dangerMessage(t('must-be-at-least-n', { n: 1 })) },
    },
    {
      name: 'requires at least one manually selected backup repository',
      mountForm: () => mountBackupRepositoryForm({ backupRepositoryScopeType: 'manual' }),
      errors: { backupRepositoryIds: dangerMessage(t('select-at-least-one-backup-repository')) },
    },
    {
      name: 'requires the query of a dynamic selection',
      mountForm: () => mountBackupRepositoryForm({ backupRepositoryScopeType: 'smart' }),
      errors: { backupRepositoryFilter: dangerMessage(t('query-required')) },
    },
    {
      name: 'requires a query matching at least one backup repository',
      mountForm: () =>
        mountBackupRepositoryForm({ backupRepositoryScopeType: 'smart', backupRepositoryFilter: 'type:s3' }),
      errors: { backupRepositoryFilter: dangerMessage(t('query-matches-no-backup-repository')) },
    },
    {
      name: 'rejects a negative long term retention',
      mountForm: () => mountBackupRepositoryForm({ ltrWeeklyRetention: -1 }),
      errors: { ltrWeeklyRetention: dangerMessage(t('must-be-at-least-n', { n: 0 })) },
    },
  ])
})

describe('getKeepLabel', () => {
  itLabels(
    mountBackupRepositoryForm,
    (form, [period, value]: [LongTermRetentionPeriod, number | undefined]) => form.getKeepLabel(period, value),
    [
      [['daily', undefined], t('first-of-day')],
      [['weekly', undefined], t('first-of-week')],
      [['monthly', undefined], t('first-of-month')],
      [['yearly', undefined], t('first-of-year')],
      [['daily', 2], '02:00'],
      [['weekly', 1], 'Monday'],
      [['monthly', 15], '15'],
      [['yearly', 0], 'January'],
      [['daily', 99], '99'],
    ]
  )
})

describe('getDistributionLabel', () => {
  itLabels(
    mountBackupRepositoryForm,
    (form, distribution: BackupJobBackupDistribution) => form.getDistributionLabel(distribution),
    [
      ['every', t('store-backups-on-every-backup-repository')],
      ['distribute', t('distribute-backups-across-backup-repositories')],
    ]
  )
})

describe('getScopeTypeLabel', () => {
  itLabels(mountBackupRepositoryForm, (form, scopeType: BackupJobScopeType) => form.getScopeTypeLabel(scopeType), [
    ['all', t('all-objects-brs')],
  ])
})
