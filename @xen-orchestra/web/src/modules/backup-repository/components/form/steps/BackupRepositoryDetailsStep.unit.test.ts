import BackupRepositoryAzureFields from '@/modules/backup-repository/components/form/fields/BackupRepositoryAzureFields.vue'
import BackupRepositoryLocalFields from '@/modules/backup-repository/components/form/fields/BackupRepositoryLocalFields.vue'
import BackupRepositoryNfsFields from '@/modules/backup-repository/components/form/fields/BackupRepositoryNfsFields.vue'
import BackupRepositoryS3Fields from '@/modules/backup-repository/components/form/fields/BackupRepositoryS3Fields.vue'
import BackupRepositorySmbFields from '@/modules/backup-repository/components/form/fields/BackupRepositorySmbFields.vue'
import BackupRepositoryDetailsStep from '@/modules/backup-repository/components/form/steps/BackupRepositoryDetailsStep.vue'
import { useNewBackupRepositoryForm } from '@/modules/backup-repository/form/new/use-new-backup-repository-form.ts'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { proxyCollectionMock, mockXoProxyCollection } from '@/test/mock-xo-proxy-collection.ts'
import { mountComposable } from '@/test/mount-composable.ts'
import { findShownComponentNames } from '@core-test/find-shown-components.ts'
import { mount, type VueWrapper } from '@vue/test-utils'
import type { BackupRepositoryType } from 'xo-remote-parser'

mockXoProxyCollection()

beforeEach(() => {
  proxyCollectionMock.reset()
})

const FIELDS = {
  local: BackupRepositoryLocalFields,
  nfs: BackupRepositoryNfsFields,
  smb: BackupRepositorySmbFields,
  s3: BackupRepositoryS3Fields,
  azure: BackupRepositoryAzureFields,
}

type FieldsName = keyof typeof FIELDS

function mountDetailsStep(type?: BackupRepositoryType) {
  const { details } = mountComposable(() => useNewBackupRepositoryForm()).wrapper.vm

  return mount(BackupRepositoryDetailsStep, {
    props: { type, details },
    global: createGlobalTestConfig(),
  })
}

function findRenderedFields(wrapper: VueWrapper) {
  return findShownComponentNames(wrapper, FIELDS)
}

it('renders no field until a type is selected', () => {
  expect(findRenderedFields(mountDetailsStep())).toEqual([])
})

it.each<[BackupRepositoryType, FieldsName]>([
  ['file', 'local'],
  ['nfs', 'nfs'],
  ['smb', 'smb'],
  ['s3', 's3'],
  ['azure', 'azure'],
  ['azurite', 'azure'],
])('renders only the fields of the %s type', (type, fieldsName) => {
  expect(findRenderedFields(mountDetailsStep(type))).toEqual([fieldsName])
})

it('offers the HTTPS setting for the azurite type only', () => {
  const isAzurite = (type: BackupRepositoryType) =>
    mountDetailsStep(type).getComponent(BackupRepositoryAzureFields).props('isAzurite')

  expect({ azure: isAzurite('azure'), azurite: isAzurite('azurite') }).toEqual({ azure: false, azurite: true })
})
