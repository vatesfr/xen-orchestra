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
import { COMPLETE_BACKUP_REPOSITORY_DETAILS } from '@/test/backup-repository-details.ts'
import { parse as parseBackupRepositoryUrl } from 'xo-remote-parser'

const { file: FILE, nfs: NFS, smb: SMB, s3: S3, azure: AZURE } = COMPLETE_BACKUP_REPOSITORY_DETAILS

describe('the payload builder of each repository type', () => {
  it.each([
    [
      'a local repository with its path',
      () => buildLocalBackupRepositoryDetailsPayload(FILE),
      { urlInfo: { type: 'file', path: FILE.path } },
    ],
    [
      'an NFS repository with its port and custom options',
      () => buildNfsBackupRepositoryDetailsPayload(NFS),
      {
        urlInfo: { type: 'nfs', host: NFS.host, port: NFS.port, path: NFS.path },
        options: NFS.customOptions,
      },
    ],
    [
      'an NFS repository on the default port, without custom options',
      () => buildNfsBackupRepositoryDetailsPayload({ ...NFS, port: '', customOptions: '' }),
      { urlInfo: { type: 'nfs', host: NFS.host, port: NFS_DEFAULT_PORT, path: NFS.path } },
    ],
    [
      'an SMB repository with its credentials and custom options',
      () => buildSmbBackupRepositoryDetailsPayload(SMB),
      {
        urlInfo: {
          type: 'smb',
          host: SMB.pathOnShare,
          path: SMB.subfolder,
          domain: SMB.domain,
          username: SMB.username,
          password: SMB.password,
        },
        options: SMB.customOptions,
      },
    ],
    [
      'an SMB repository on the default domain, without custom options',
      () => buildSmbBackupRepositoryDetailsPayload({ ...SMB, domain: '', customOptions: '' }),
      { urlInfo: expect.objectContaining({ domain: SMB_DEFAULT_DOMAIN }) },
    ],
    [
      'an S3 repository with its bucket and path in bucket, allowing unauthorized certificates',
      () => buildS3BackupRepositoryDetailsPayload(S3),
      {
        urlInfo: {
          type: 's3',
          protocol: 'https',
          host: S3.endpoint,
          path: 'backups/xo',
          region: S3.region,
          username: S3.accessKeyId,
          password: S3.secret,
          allowUnauthorized: true,
        },
      },
    ],
    [
      'an Azure repository with its container and path in container',
      () => buildAzureBackupRepositoryDetailsPayload(AZURE, 'azure'),
      {
        urlInfo: {
          type: 'azure',
          protocol: 'https',
          host: AZURE.hostName,
          path: 'backups/xo',
          username: AZURE.accountName,
          password: AZURE.key,
        },
      },
    ],
  ])('describes %s', (_, buildPayload, payload) => {
    expect(buildPayload()).toEqual(payload)
  })

  it.each([
    [
      'leaves the unauthorized certificates out of S3 when not allowed',
      () => buildS3BackupRepositoryDetailsPayload({ ...S3, allowUnauthorized: false }),
      expect.not.objectContaining({ allowUnauthorized: expect.anything() }),
    ],
    [
      'uses HTTP on S3 when HTTPS is off',
      () => buildS3BackupRepositoryDetailsPayload({ ...S3, useHttps: false }),
      expect.objectContaining({ protocol: 'http' }),
    ],
    [
      'keeps the Azurite type',
      () => buildAzureBackupRepositoryDetailsPayload(AZURE, 'azurite'),
      expect.objectContaining({ type: 'azurite' }),
    ],
    [
      'uses HTTP on Azure when HTTPS is off',
      () => buildAzureBackupRepositoryDetailsPayload({ ...AZURE, useHttps: false }, 'azure'),
      expect.objectContaining({ protocol: 'http' }),
    ],
  ])('%s', (_, buildPayload, urlInfo) => {
    expect(buildPayload().urlInfo).toEqual(urlInfo)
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
