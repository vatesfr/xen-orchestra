import NewBackupRepositoryReviewStep from '@/modules/backup-repository/components/form/steps/NewBackupRepositoryReviewStep.vue'
import { useNewBackupRepositoryForm } from '@/modules/backup-repository/form/new/use-new-backup-repository-form.ts'
import {
  NFS_DEFAULT_PORT,
  SMB_DEFAULT_DOMAIN,
} from '@/modules/backup-repository/utils/xo-backup-repository-details-payload.util.ts'
import { MASKED_SECRET } from '@/modules/backup-repository/utils/xo-backup-repository.util.ts'
import {
  type BackupRepositoryDetailsFormData,
  COMPLETE_BACKUP_REPOSITORY_DETAILS,
  fillBackupRepositoryDetails,
  VALID_BACKUP_REPOSITORY_DETAILS,
} from '@/test/backup-repository-details.ts'
import { createProxy } from '@/test/create-proxy.ts'
import { findLabelledValues } from '@/test/find-rendered-values.ts'
import { findTitleLabel } from '@/test/find-titles.ts'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { t } from '@/test/i18n.ts'
import { proxyCollectionMock, mockXoProxyCollection } from '@/test/mock-xo-proxy-collection.ts'
import { mountComposable } from '@/test/mount-composable.ts'
import { getButton } from '@core-test/get-button.ts'
import { flushPromises, mount } from '@vue/test-utils'
import type { BackupRepositoryType } from 'xo-remote-parser'

const PROXY = createProxy()

mockXoProxyCollection()

beforeEach(() => {
  proxyCollectionMock.proxies.value = [PROXY]
})

type NewForm = ReturnType<typeof useNewBackupRepositoryForm>

async function mountReviewStep({
  type = 'nfs',
  general = {},
  details = {},
}: {
  type?: BackupRepositoryType
  general?: Partial<NewForm['general']['formData']>
  details?: BackupRepositoryDetailsFormData
} = {}) {
  const form = mountComposable(() => useNewBackupRepositoryForm()).wrapper.vm

  form.general.formData.type = type
  await flushPromises()

  Object.assign(form.general.formData, { name: 'My repository', ...general })
  fillBackupRepositoryDetails(form, details)
  await flushPromises()

  const wrapper = mount(NewBackupRepositoryReviewStep, {
    props: { general: form.general, details: form.details, detailsTitle: 'Details' },
    global: createGlobalTestConfig(),
  })

  const [generalSection, detailsSection] = wrapper.findAll('.section')

  return { wrapper, generalSection, detailsSection }
}

describe('general section', () => {
  it('shows the name, type, storage mode, proxy and encryption', async () => {
    const { generalSection } = await mountReviewStep({ type: 'nfs', general: { backupFormat: 'vhd' } })

    expect(findLabelledValues(generalSection)).toEqual({
      [t('name')]: 'My repository',
      [t('type')]: t('nfs'),
      [t('backup-format')]: t('vhd-file'),
      [t('proxy')]: '',
      [t('encryption')]: t('disabled'),
    })
  })

  it('shows the block based storage mode', async () => {
    const { generalSection } = await mountReviewStep({ type: 's3' })

    expect(findLabelledValues(generalSection)).toMatchObject({ [t('backup-format')]: t('block-based') })
  })

  it('shows the name of the selected proxy', async () => {
    const { generalSection } = await mountReviewStep({ general: { proxy: PROXY.id } })

    expect(findLabelledValues(generalSection)).toMatchObject({ [t('proxy')]: PROXY.name })
  })

  it('shows the encryption as enabled, without showing its key', async () => {
    const encryptionKey = '0123456789abcdef0123456789abcdef'
    const { wrapper, generalSection } = await mountReviewStep({
      type: 's3',
      general: { encrypted: true, encryptionKey },
    })

    expect(findLabelledValues(generalSection)).toMatchObject({ [t('encryption')]: t('enabled') })
    expect(wrapper.text()).not.toContain(encryptionKey)
  })
})

describe('details section', () => {
  it('is titled after the given details title', async () => {
    const { detailsSection } = await mountReviewStep()

    expect(findTitleLabel(detailsSection)).toBe('Details')
  })

  it.each([
    [
      'the path of a local repository',
      'file',
      { file: COMPLETE_BACKUP_REPOSITORY_DETAILS.file },
      { [t('path')]: COMPLETE_BACKUP_REPOSITORY_DETAILS.file.path },
    ],
    [
      'the host, port, path and custom options of an NFS repository',
      'nfs',
      { nfs: COMPLETE_BACKUP_REPOSITORY_DETAILS.nfs },
      {
        [t('host')]: COMPLETE_BACKUP_REPOSITORY_DETAILS.nfs.host,
        [t('port')]: COMPLETE_BACKUP_REPOSITORY_DETAILS.nfs.port,
        [t('path-on-share')]: COMPLETE_BACKUP_REPOSITORY_DETAILS.nfs.path,
        [t('custom-options')]: COMPLETE_BACKUP_REPOSITORY_DETAILS.nfs.customOptions,
      },
    ],
    [
      'the share with its subfolder, the credentials and the domain of an SMB repository',
      'smb',
      { smb: COMPLETE_BACKUP_REPOSITORY_DETAILS.smb },
      {
        [t('path-on-share')]: '\\\\nas\\backups\\xo',
        [t('username')]: COMPLETE_BACKUP_REPOSITORY_DETAILS.smb.username,
        [t('password')]: MASKED_SECRET,
        [t('domain')]: COMPLETE_BACKUP_REPOSITORY_DETAILS.smb.domain,
        [t('custom-options')]: COMPLETE_BACKUP_REPOSITORY_DETAILS.smb.customOptions,
      },
    ],
    [
      'the endpoint, security settings, credentials, bucket and path of an S3 repository',
      's3',
      { s3: COMPLETE_BACKUP_REPOSITORY_DETAILS.s3 },
      {
        [t('endpoint-url')]: COMPLETE_BACKUP_REPOSITORY_DETAILS.s3.endpoint,
        [t('https')]: t('enabled'),
        [t('unauthorized')]: t('enabled'),
        [t('region')]: COMPLETE_BACKUP_REPOSITORY_DETAILS.s3.region,
        [t('access-key-id')]: COMPLETE_BACKUP_REPOSITORY_DETAILS.s3.accessKeyId,
        [t('secret')]: MASKED_SECRET,
        [t('bucket-name')]: COMPLETE_BACKUP_REPOSITORY_DETAILS.s3.bucket,
        [t('path-in-bucket')]: COMPLETE_BACKUP_REPOSITORY_DETAILS.s3.pathInBucket,
      },
    ],
    [
      'the host, credentials, container and path of an Azure repository, without the HTTPS setting',
      'azure',
      { azure: COMPLETE_BACKUP_REPOSITORY_DETAILS.azure },
      {
        [t('host')]: COMPLETE_BACKUP_REPOSITORY_DETAILS.azure.hostName,
        [t('account-name')]: COMPLETE_BACKUP_REPOSITORY_DETAILS.azure.accountName,
        [t('key')]: MASKED_SECRET,
        [t('container-name')]: COMPLETE_BACKUP_REPOSITORY_DETAILS.azure.containerName,
        [t('path-in-container')]: COMPLETE_BACKUP_REPOSITORY_DETAILS.azure.pathInContainer,
      },
    ],
  ] satisfies [string, BackupRepositoryType, BackupRepositoryDetailsFormData, Record<string, string>][])(
    'shows %s',
    async (_, type, details, labelledValues) => {
      const { detailsSection } = await mountReviewStep({ type, details })

      expect(findLabelledValues(detailsSection)).toEqual(labelledValues)
    }
  )

  it.each([
    [
      'the default NFS port when none is given',
      'nfs',
      { nfs: VALID_BACKUP_REPOSITORY_DETAILS.nfs },
      { [t('port')]: NFS_DEFAULT_PORT },
    ],
    [
      'the share alone, and the default SMB domain, when no subfolder nor domain is given',
      'smb',
      { smb: VALID_BACKUP_REPOSITORY_DETAILS.smb },
      { [t('path-on-share')]: '\\\\nas\\backups', [t('domain')]: SMB_DEFAULT_DOMAIN },
    ],
    [
      'the HTTPS setting of an Azurite repository',
      'azurite',
      { azure: { useHttps: false } },
      { [t('https')]: t('disabled') },
    ],
  ] satisfies [string, BackupRepositoryType, BackupRepositoryDetailsFormData, Record<string, string>][])(
    'shows %s',
    async (_, type, details, labelledValues) => {
      const { detailsSection } = await mountReviewStep({ type, details })

      expect(findLabelledValues(detailsSection)).toMatchObject(labelledValues)
    }
  )

  it('leaves the unauthorized certificates out for an S3 repository over HTTP', async () => {
    const { detailsSection } = await mountReviewStep({ type: 's3', details: { s3: { useHttps: false } } })

    const labelledValues = findLabelledValues(detailsSection)

    expect(labelledValues).toMatchObject({ [t('https')]: t('disabled') })
    expect(labelledValues).not.toHaveProperty(t('unauthorized'))
  })

  it('never shows a secret', async () => {
    const { wrapper } = await mountReviewStep({
      type: 'smb',
      details: { smb: COMPLETE_BACKUP_REPOSITORY_DETAILS.smb },
    })

    expect(wrapper.text()).not.toContain(COMPLETE_BACKUP_REPOSITORY_DETAILS.smb.password)
  })

  it('leaves a secret empty, rather than masked, when none is given', async () => {
    const { detailsSection } = await mountReviewStep({ type: 'smb' })

    expect(findLabelledValues(detailsSection)).toMatchObject({ [t('password')]: '' })
  })
})

describe('edit', () => {
  it.each([
    { step: 'general', section: 'generalSection' },
    { step: 'details', section: 'detailsSection' },
  ] as const)('asks to edit the $step step from the $step section', async ({ step, section }) => {
    const { wrapper, [section]: sectionWrapper } = await mountReviewStep()

    await getButton(sectionWrapper, t('action:edit')).trigger('click')

    expect(wrapper.emitted('edit')).toEqual([[step]])
  })
})
