import {
  buildAzureBackupRepositoryDetailsPayload,
  buildBackupRepositoryDetailsPayload,
  buildLocalBackupRepositoryDetailsPayload,
  buildNfsBackupRepositoryDetailsPayload,
  buildS3BackupRepositoryDetailsPayload,
  buildSmbBackupRepositoryDetailsPayload,
  NFS_DEFAULT_PORT,
  SMB_DEFAULT_DOMAIN,
} from '@/modules/backup-repository/utils/xo-backup-repository-details-payload.util.ts'
import { parse as parseBackupRepositoryUrl } from 'xo-remote-parser'

const NFS_FORM_DATA = { host: '192.168.1.10', port: '2050', path: '/exports/backups', customOptions: 'vers=4' }

const SMB_FORM_DATA = {
  pathOnShare: '192.168.1.10\\share',
  subfolder: 'backups',
  domain: 'CORP',
  username: 'admin',
  password: 'secret',
  customOptions: 'vers=3.0',
}

const S3_FORM_DATA = {
  endpoint: 's3.us-east-2.amazonaws.com',
  useHttps: true,
  allowUnauthorized: false,
  region: 'us-east-2',
  accessKeyId: 'AKID',
  secret: 'secret',
  bucket: 'bucket',
  pathInBucket: 'backups',
}

const AZURE_FORM_DATA = {
  hostName: 'account.blob.core.windows.net',
  useHttps: true,
  accountName: 'account',
  key: 'key',
  containerName: 'container',
  pathInContainer: 'backups',
}

describe('the payload builder of each repository type', () => {
  it.each([
    [
      'a local repository with its path',
      () => buildLocalBackupRepositoryDetailsPayload({ path: '/var/backups' }),
      { urlInfo: { type: 'file', path: '/var/backups' } },
    ],
    [
      'an NFS repository with its port and custom options',
      () => buildNfsBackupRepositoryDetailsPayload(NFS_FORM_DATA),
      {
        urlInfo: { type: 'nfs', host: '192.168.1.10', port: '2050', path: '/exports/backups' },
        options: 'vers=4',
      },
    ],
    [
      'an NFS repository on the default port, without custom options',
      () => buildNfsBackupRepositoryDetailsPayload({ ...NFS_FORM_DATA, port: '', customOptions: '' }),
      { urlInfo: { type: 'nfs', host: '192.168.1.10', port: NFS_DEFAULT_PORT, path: '/exports/backups' } },
    ],
    [
      'an SMB repository with its credentials and custom options',
      () => buildSmbBackupRepositoryDetailsPayload(SMB_FORM_DATA),
      {
        urlInfo: {
          type: 'smb',
          host: '192.168.1.10\\share',
          path: 'backups',
          domain: 'CORP',
          username: 'admin',
          password: 'secret',
        },
        options: 'vers=3.0',
      },
    ],
    [
      'an SMB repository on the default domain, without custom options',
      () => buildSmbBackupRepositoryDetailsPayload({ ...SMB_FORM_DATA, domain: '', customOptions: '' }),
      { urlInfo: expect.objectContaining({ domain: SMB_DEFAULT_DOMAIN }) },
    ],
    [
      'an S3 repository with its bucket and path in bucket',
      () => buildS3BackupRepositoryDetailsPayload(S3_FORM_DATA),
      {
        urlInfo: {
          type: 's3',
          protocol: 'https',
          host: 's3.us-east-2.amazonaws.com',
          path: 'bucket/backups',
          region: 'us-east-2',
          username: 'AKID',
          password: 'secret',
        },
      },
    ],
    [
      'an Azure repository with its container and path in container',
      () => buildAzureBackupRepositoryDetailsPayload(AZURE_FORM_DATA, 'azure'),
      {
        urlInfo: {
          type: 'azure',
          protocol: 'https',
          host: 'account.blob.core.windows.net',
          path: 'container/backups',
          username: 'account',
          password: 'key',
        },
      },
    ],
  ])('describes %s', (_, buildPayload, payload) => {
    expect(buildPayload()).toEqual(payload)
  })

  it.each([
    [
      'allows unauthorized certificates on S3 when asked to',
      () => buildS3BackupRepositoryDetailsPayload({ ...S3_FORM_DATA, allowUnauthorized: true }),
      { allowUnauthorized: true },
    ],
    [
      'uses HTTP on S3 when HTTPS is off',
      () => buildS3BackupRepositoryDetailsPayload({ ...S3_FORM_DATA, useHttps: false }),
      { protocol: 'http' },
    ],
    [
      'keeps the Azurite type',
      () => buildAzureBackupRepositoryDetailsPayload(AZURE_FORM_DATA, 'azurite'),
      { type: 'azurite' },
    ],
    [
      'uses HTTP on Azure when HTTPS is off',
      () => buildAzureBackupRepositoryDetailsPayload({ ...AZURE_FORM_DATA, useHttps: false }, 'azure'),
      { protocol: 'http' },
    ],
  ])('%s', (_, buildPayload, urlInfo) => {
    expect(buildPayload().urlInfo).toMatchObject(urlInfo)
  })
})

describe('buildBackupRepositoryDetailsPayload', () => {
  it('rebuilds the details of a repository from its url and options', () => {
    expect(
      buildBackupRepositoryDetailsPayload(
        parseBackupRepositoryUrl('nfs://192.168.1.10:2049:/exports/backups'),
        'vers=3',
        {}
      )
    ).toEqual({
      urlInfo: { type: 'nfs', host: '192.168.1.10', port: '2049', path: '/exports/backups' },
      options: 'vers=3',
    })
  })

  it('applies the changes over the details of the repository', () => {
    expect(
      buildBackupRepositoryDetailsPayload(
        parseBackupRepositoryUrl('nfs://192.168.1.10:2049:/exports/backups'),
        'vers=3',
        {
          host: '192.168.1.20',
          customOptions: 'vers=4',
        }
      )
    ).toEqual({
      urlInfo: { type: 'nfs', host: '192.168.1.20', port: '2049', path: '/exports/backups' },
      options: 'vers=4',
    })
  })

  it('rebuilds the details of an Azurite repository with its own type', () => {
    expect(
      buildBackupRepositoryDetailsPayload(
        parseBackupRepositoryUrl('azurite+http://devstoreaccount1:key@127.0.0.1:10000/container'),
        undefined,
        {}
      )?.urlInfo
    ).toMatchObject({ type: 'azurite', protocol: 'http', host: '127.0.0.1:10000' })
  })

  it('returns no details for an unrecognized url', () => {
    expect(
      buildBackupRepositoryDetailsPayload(parseBackupRepositoryUrl('ftp://192.168.1.10/backups'), undefined, {})
    ).toBeUndefined()
  })
})
