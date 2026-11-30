import {
  type BackupJobDataSource,
  type BackupJobMode,
  type BackupJobSourceFormData,
  useBackupJobSourceForm,
} from '@/modules/backup-job/form/use-backup-job-source-form.ts'
import type { BackupJobScopeType } from '@/modules/backup-job/types/backup-job-form.type.ts'
import type { FrontXoBackupRepository } from '@/modules/backup-repository/remote-resources/use-xo-backup-repository-collection.ts'
import type { FrontXoPool } from '@/modules/pool/remote-resources/use-xo-pool-collection.ts'
import { toPoolQueryPreviewItem } from '@/modules/pool/utils/xo-pool-query-preview-item.util.ts'
import type { FrontXoVm } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import { toVmQueryPreviewItem } from '@/modules/vm/utils/xo-vm-query-preview-item.util.ts'
import { BACKUP_JOB_WEB_VM } from '@/test/backup-job-fixtures.ts'
import { mockBackupJobFormCollections } from '@/test/backup-job-form-collections.ts'
import { createBackupJobSourceFormData } from '@/test/backup-job-form-data.ts'
import { createBr, PROXY_BR } from '@/test/create-br.ts'
import { createPool } from '@/test/create-pool.ts'
import { createProxy, PROXY_ID } from '@/test/create-proxy.ts'
import { createVmBackupArchive } from '@/test/create-vm-backup-archive.ts'
import { createVm } from '@/test/create-vm.ts'
import { itIsInvalid, itIsValid, itLabels } from '@/test/form-cases.ts'
import { t } from '@/test/i18n.ts'
import { backupRepositoryCollectionMock } from '@/test/mock-xo-backup-repository-collection.ts'
import { xoCollectionsMock } from '@/test/mock-xo-collections.ts'
import { proxyCollectionMock } from '@/test/mock-xo-proxy-collection.ts'
import { vmBackupArchiveCollectionMock } from '@/test/mock-xo-vm-backup-archive-collection.ts'
import { vmCollectionMock } from '@/test/mock-xo-vm-collection.ts'
import { mountFormComposable } from '@/test/mount-composable.ts'
import { dangerMessage } from '@core-test/field-messages.ts'
import { VM_POWER_STATE } from '@vates/types'
import { flushPromises } from '@vue/test-utils'

const SOURCE_BR = createBr({ id: 'br-source' as FrontXoBackupRepository['id'] })

const DB_VM = createVm({
  id: 'vm-db' as FrontXoVm['id'],
  name_label: 'Database',
  tags: ['dev'],
  power_state: VM_POWER_STATE.HALTED,
})

const MAIN_POOL = createPool({
  id: 'pool-main' as FrontXoPool['id'],
  name_label: 'Main pool',
  name_description: 'Production',
})
const TEST_POOL = createPool({ id: 'pool-test' as FrontXoPool['id'], name_label: 'Test pool' })

mockBackupJobFormCollections()

beforeEach(() => {
  proxyCollectionMock.proxies.value = [createProxy({ id: PROXY_ID })]
  backupRepositoryCollectionMock.backupRepositories.value = [SOURCE_BR, PROXY_BR]
  vmCollectionMock.vms.value = [BACKUP_JOB_WEB_VM, DB_VM]
  xoCollectionsMock.pools.value = [MAIN_POOL, TEST_POOL]
  vmBackupArchiveCollectionMock.backupArchives.value = [
    createVmBackupArchive(BACKUP_JOB_WEB_VM, 'delta', 1000),
    createVmBackupArchive(BACKUP_JOB_WEB_VM, 'delta', 3000),
    createVmBackupArchive(BACKUP_JOB_WEB_VM, 'full', 5000),
    createVmBackupArchive(DB_VM, 'full', 2000),
  ]
})

function mountSourceForm(formData: Partial<BackupJobSourceFormData> = {}) {
  return mountFormComposable(useBackupJobSourceForm, createBackupJobSourceFormData(formData))
}

const MIRROR_FORM_DATA: Partial<BackupJobSourceFormData> = {
  dataSource: 'mirror',
  sourceBackupRepository: SOURCE_BR.id,
}

describe('hasVmSelection', () => {
  it.each(['vm', 'mirror'] as const)('selects VMs for a %s backup', dataSource => {
    expect(mountSourceForm({ dataSource }).hasVmSelection).toBe(true)
  })

  it('selects no VM for a metadata backup', () => {
    expect(mountSourceForm({ dataSource: 'metadata' }).hasVmSelection).toBe(false)
  })
})

describe('hasPoolSelection', () => {
  it('selects pools for a metadata backup saving the pools metadata', () => {
    expect(mountSourceForm({ dataSource: 'metadata' }).hasPoolSelection).toBe(true)
  })

  it('selects no pool for a metadata backup saving the XO config only', () => {
    const form = mountSourceForm({ dataSource: 'metadata', saveXoConfig: true, savePoolsMetadata: false })

    expect(form.hasPoolSelection).toBe(false)
  })

  it('selects no pool for a VM backup', () => {
    expect(mountSourceForm().hasPoolSelection).toBe(false)
  })
})

describe('formData', () => {
  it('keeps the selected VMs of a VM backup when its mode changes', async () => {
    const form = mountSourceForm({ scopeType: 'manual', vmIds: [BACKUP_JOB_WEB_VM.id] })

    form.formData.mode = 'full'
    await flushPromises()

    expect(form.formData.vmIds).toEqual([BACKUP_JOB_WEB_VM.id])
  })

  it('clears the selected VMs of a mirror backup when its mode changes', async () => {
    const form = mountSourceForm({ ...MIRROR_FORM_DATA, scopeType: 'manual', vmIds: [BACKUP_JOB_WEB_VM.id] })

    form.formData.mode = 'full'
    await flushPromises()

    expect(form.formData.vmIds).toEqual([])
  })

  it('clears the selection query of a mirror backup when its source backup repository changes', async () => {
    const form = mountSourceForm({ ...MIRROR_FORM_DATA, scopeType: 'smart', vmFilter: 'tags:prod' })

    form.formData.sourceBackupRepository = undefined
    await flushPromises()

    expect(form.formData.vmFilter).toBe('')
  })

  it('drops the source backup repository which does not use the new proxy', async () => {
    const form = mountSourceForm(MIRROR_FORM_DATA)

    form.formData.proxy = PROXY_ID
    await flushPromises()

    expect(form.formData.sourceBackupRepository).toBeUndefined()
  })
})

describe('mirrorVms', () => {
  it('lists the VMs backed up on the source backup repository in the mode of the job', () => {
    const form = mountSourceForm(MIRROR_FORM_DATA)

    expect(form.mirrorVms).toEqual([
      {
        id: BACKUP_JOB_WEB_VM.id,
        name_label: BACKUP_JOB_WEB_VM.name_label,
        tags: BACKUP_JOB_WEB_VM.tags,
        powerState: BACKUP_JOB_WEB_VM.power_state,
        backupCount: 2,
        lastBackupDate: 3000,
      },
    ])
  })
})

describe('matchedSelectionItems', () => {
  it('previews the VMs matching the selection query', () => {
    const form = mountSourceForm({ scopeType: 'smart', vmFilter: 'tags:dev' })

    expect(form.matchedSelectionItems).toEqual([toVmQueryPreviewItem(DB_VM.id, DB_VM.name_label, DB_VM.power_state)])
  })

  it('previews the backed up VMs matching the selection query of a mirror backup', () => {
    const form = mountSourceForm({ ...MIRROR_FORM_DATA, mode: 'full', scopeType: 'smart', vmFilter: 'tags:dev' })

    expect(form.matchedSelectionItems).toEqual([toVmQueryPreviewItem(DB_VM.id, DB_VM.name_label, DB_VM.power_state)])
  })
})

describe('selectedSelectionItems', () => {
  it('previews the manually selected VMs', () => {
    const form = mountSourceForm({ scopeType: 'manual', vmIds: [BACKUP_JOB_WEB_VM.id] })

    expect(form.selectedSelectionItems).toEqual([
      toVmQueryPreviewItem(BACKUP_JOB_WEB_VM.id, BACKUP_JOB_WEB_VM.name_label, BACKUP_JOB_WEB_VM.power_state),
    ])
  })
})

describe('matchedPoolItems', () => {
  it('previews the pools matching the selection query', () => {
    const form = mountSourceForm({ dataSource: 'metadata', scopeType: 'smart', poolFilter: 'name_label:Main' })

    expect(form.matchedPoolItems).toEqual([toPoolQueryPreviewItem(MAIN_POOL.id, MAIN_POOL.name_label)])
  })

  it('matches the description of the pools under the property name used by the backups', () => {
    const form = mountSourceForm({ dataSource: 'metadata', scopeType: 'smart', poolFilter: 'description:Production' })

    expect(form.matchedPoolItems).toEqual([toPoolQueryPreviewItem(MAIN_POOL.id, MAIN_POOL.name_label)])
  })
})

describe('selectedPoolItems', () => {
  it('previews the manually selected pools', () => {
    const form = mountSourceForm({ dataSource: 'metadata', scopeType: 'manual', poolIds: [TEST_POOL.id] })

    expect(form.selectedPoolItems).toEqual([toPoolQueryPreviewItem(TEST_POOL.id, TEST_POOL.name_label)])
  })
})

describe('validate', () => {
  itIsValid([{ name: 'accepts a backup of every VM', mountForm: () => mountSourceForm() }])

  itIsInvalid([
    {
      name: 'requires the name',
      mountForm: () => mountSourceForm({ name: '' }),
      errors: { name: dangerMessage(t('name-required')) },
    },
    {
      name: 'requires the source backup repository of a mirror backup',
      mountForm: () => mountSourceForm({ dataSource: 'mirror' }),
      errors: { sourceBackupRepository: dangerMessage(t('source-backup-repository-mandatory')) },
    },
    {
      name: 'requires at least one manually selected VM',
      mountForm: () => mountSourceForm({ scopeType: 'manual' }),
      errors: { vmIds: dangerMessage(t('select-at-least-one-object')) },
    },
    {
      name: 'requires the query of a dynamic VM selection',
      mountForm: () => mountSourceForm({ scopeType: 'smart' }),
      errors: { vmFilter: dangerMessage(t('query-required')) },
    },
    {
      name: 'rejects an invalid query',
      mountForm: () => mountSourceForm({ scopeType: 'smart', vmFilter: 'name_label:(' }),
      errors: { vmFilter: dangerMessage(t('invalid-query')) },
    },
    {
      name: 'requires the XO config or the pools metadata for a metadata backup',
      mountForm: () => mountSourceForm({ dataSource: 'metadata', savePoolsMetadata: false }),
      errors: { savePoolsMetadata: dangerMessage(t('select-at-least-one-option')) },
    },
    {
      name: 'requires at least one manually selected pool',
      mountForm: () => mountSourceForm({ dataSource: 'metadata', scopeType: 'manual' }),
      errors: { poolIds: dangerMessage(t('select-at-least-one-object')) },
    },
  ])
})

describe('getDataSourceLabel', () => {
  itLabels(mountSourceForm, (form, dataSource: BackupJobDataSource) => form.getDataSourceLabel(dataSource), [
    ['vm', t('vms-on-sr')],
    ['mirror', t('vms-on-br')],
    ['metadata', t('pool-metadata-and-xo-config')],
  ])
})

describe('getModeLabel', () => {
  itLabels(mountSourceForm, (form, mode: BackupJobMode) => form.getModeLabel(mode), [
    ['delta', t('incremental')],
    ['full', t('full')],
  ])
})

describe('getScopeTypeLabel', () => {
  describe('of a VM backup', () => {
    itLabels(mountSourceForm, (form, scopeType: BackupJobScopeType) => form.getScopeTypeLabel(scopeType), [
      ['all', t('all-objects-vms')],
    ])
  })

  describe('of a metadata backup', () => {
    itLabels(
      () => mountSourceForm({ dataSource: 'metadata' }),
      (form, scopeType: BackupJobScopeType) => form.getScopeTypeLabel(scopeType),
      [['all', t('all-objects-pools')]]
    )
  })
})
