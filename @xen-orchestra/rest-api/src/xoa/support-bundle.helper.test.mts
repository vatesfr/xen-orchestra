import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { findLeaks, OBFUSCATED_VALUE } from '@vates/obfuscate'

import {
  ANONYMIZED_VALUE,
  anonymizeFreeText,
  anonymizeTask,
  collectConfigSecrets,
  collectXapiSecrets,
  getRpuTracePoolId,
  getXapiTypeGroup,
  maskSecrets,
  parseRpuTraceLine,
  redactBackupArchive,
  redactConfigEntry,
  redactXapiRecord,
} from './support-bundle.helper.mjs'

describe('redactConfigEntry', () => {
  it('keeps the remote URL structure but not its credentials, encryption key and mount options', () => {
    const remotes = [
      {
        id: 'r1',
        name: 'smb',
        url: 'smb://admin:smb-password@WORKGROUP\\\\nas\\share/backups?encryptionKey=%22aes-key-1234%22',
        options: 'vers=3.0,password=other-password',
      },
      { id: 'r2', name: 's3', url: 's3://ACCESSKEY:s3-secret-key@s3.example.org/bucket/dir' },
    ]

    const [smb, s3] = redactConfigEntry('remotes', remotes) as Record<string, string>[]

    assert.equal(smb.name, 'smb')
    assert.ok(smb.url.startsWith('smb://admin:'))
    assert.ok(smb.url.includes('nas'))
    assert.equal(smb.options, OBFUSCATED_VALUE)
    assert.ok(s3.url.includes('ACCESSKEY'))
    assert.ok(s3.url.includes('s3.example.org/bucket/dir'))
    assert.equal(s3.options, undefined)
    assert.deepEqual(findLeaks([smb, s3], ['smb-password', 'aes-key-1234', 'other-password', 's3-secret-key']), [])
  })

  it('replaces an unparsable remote URL', () => {
    const [remote] = redactConfigEntry('remotes', [{ url: 'foo://user:secret-value@host' }]) as Record<string, string>[]

    assert.equal(remote.url, OBFUSCATED_VALUE)
  })

  it('replaces the whole plugin configuration', () => {
    const plugins = [
      { id: 'transport-email', autoload: true, configuration: { transport: { host: 'smtp', user: 'u' } } },
    ]

    assert.deepEqual(redactConfigEntry('plugins', plugins), [
      { id: 'transport-email', autoload: true, configuration: OBFUSCATED_VALUE },
    ])
  })

  it('replaces sensitive fields of other entries', () => {
    const servers = [{ id: 's1', host: '10.0.0.1', username: 'root', password: 'pass', httpProxy: 'http://u:p@proxy' }]

    assert.deepEqual(redactConfigEntry('xenServers', servers), [
      { id: 's1', host: '10.0.0.1', username: 'root', password: OBFUSCATED_VALUE, httpProxy: OBFUSCATED_VALUE },
    ])
    assert.deepEqual(redactConfigEntry('users', [{ email: 'a', pw_hash: 'h' }]), [
      { email: 'a', pw_hash: OBFUSCATED_VALUE },
    ])
  })
})

describe('redactXapiRecord', () => {
  it('replaces sensitive device_config values and all VM xenstore_data values', () => {
    const pbd = { device_config: { target: '10.0.0.2', chapuser: 'u', chappassword: 'chap' } }
    const vm = { name_label: 'vm', xenstore_data: { 'vm-data/foo': 'bar' } }

    assert.deepEqual(redactXapiRecord('PBD', pbd), {
      device_config: { target: '10.0.0.2', chapuser: 'u', chappassword: OBFUSCATED_VALUE },
    })
    assert.deepEqual(redactXapiRecord('VM', vm), {
      name_label: 'vm',
      xenstore_data: { 'vm-data/foo': OBFUSCATED_VALUE },
    })
  })
})

describe('getXapiTypeGroup', () => {
  it('dispatches XAPI types to groups', () => {
    assert.equal(getXapiTypeGroup('VM'), 'vms')
    assert.equal(getXapiTypeGroup('VDI'), 'vms')
    assert.equal(getXapiTypeGroup('SR'), 'pools')
    assert.equal(getXapiTypeGroup('Cluster'), 'pools')
    assert.equal(getXapiTypeGroup('message'), 'xapiMessages')
    assert.equal(getXapiTypeGroup('secret'), undefined)
    assert.equal(getXapiTypeGroup('session'), undefined)
  })
})

describe('secrets collection', () => {
  it('collects values under sensitive keys, from remote URLs and XAPI secrets, ignoring short values and XAPI refs', () => {
    const secrets = new Set<string>()
    collectConfigSecrets(secrets, 'xenServers', [{ host: '10.0.0.1', password: 'server-password', useProxy: 'true' }])
    collectConfigSecrets(secrets, 'remotes', [{ url: 's3://ACCESSKEY:s3-secret-key@host/bucket' }])
    collectXapiSecrets(secrets, 'secret', { uuid: 'u', value: 'chap-secret' })
    collectXapiSecrets(secrets, 'Cluster', { cluster_token: { token: 'cluster-token-value' }, password: 'short' })
    collectXapiSecrets(secrets, 'pool', { repository_proxy_password: 'OpaqueRef:NULL' })

    assert.deepEqual([...secrets].sort(), ['chap-secret', 'cluster-token-value', 's3-secret-key', 'server-password'])
  })
})

describe('maskSecrets', () => {
  it('masks an S3 access key identical to its secret key', () => {
    const remotes = [{ id: 'r', url: 's3://minioadmin:minioadmin@10.0.0.2:9000/bucket' }]
    const secrets = new Set<string>()
    collectConfigSecrets(secrets, 'remotes', remotes)
    const redacted = redactConfigEntry('remotes', remotes)
    assert.notDeepEqual(findLeaks(redacted, secrets), [])

    const masked = maskSecrets(redacted, secrets)

    assert.deepEqual(findLeaks(masked, secrets), [])
    assert.deepEqual(masked, [{ id: 'r', url: `s3://${OBFUSCATED_VALUE}:${OBFUSCATED_VALUE}@10.0.0.2:9000/bucket` }])
  })

  it('masks every copy at any depth, the longest secret first, and keeps keys and other values', () => {
    assert.deepEqual(
      maskSecrets({ error: ['hunter2-long, hunter2 and hunter2'], hunter2: 1, end: null }, ['hunter2', 'hunter2-long']),
      { error: [`${OBFUSCATED_VALUE}, ${OBFUSCATED_VALUE} and ${OBFUSCATED_VALUE}`], hunter2: 1, end: null }
    )
  })
})

describe('RPU traces', () => {
  it('extracts the pool of trace and heartbeat files only', () => {
    const poolId = '3d1e8b6a-5f2c-4d9e-a0b1-7c6f5e4d3c2b'
    assert.equal(getRpuTracePoolId(`rpu-${poolId}-20261110T123456789Z.ndjson`), poolId)
    assert.equal(getRpuTracePoolId(`rpr-${poolId}-20261110T123456789Z.heartbeat.json`), poolId)
    assert.equal(getRpuTracePoolId(`rpu-finalize-${poolId}-20261110T123456789Z.ndjson`), poolId)
    assert.equal(getRpuTracePoolId(`rpu-${poolId}-20261110T123456789Z.heartbeat.json.tmp`), undefined)
    assert.equal(getRpuTracePoolId('notes.txt'), undefined)
  })

  it('redacts parsed lines and keeps truncated ones as text', () => {
    assert.deepEqual(parseRpuTraceLine('{"type":"property","name":"x","value":{"password":"p"}}'), {
      data: { type: 'property', name: 'x', value: { password: OBFUSCATED_VALUE } },
    })
    assert.deepEqual(parseRpuTraceLine('{"type":"info","mess'), { raw: '{"type":"info","mess' })
  })
})

describe('anonymization', () => {
  it('replaces the name of an object by its identifier and the other free-text strings by a placeholder, at any depth', () => {
    const job = {
      id: 'j1',
      name: 'nightly',
      vms: { tags: { __or: ['prod', ''] }, id: { __or: ['vm-1'] } },
      settings: { '': { reportRecipients: ['alice@example.org'] } },
    }

    assert.deepEqual(anonymizeFreeText(job, new Set(['name', 'tags', 'reportRecipients'])), {
      id: 'j1',
      name: 'j1',
      vms: { tags: { __or: [ANONYMIZED_VALUE, ''] }, id: { __or: ['vm-1'] } },
      settings: { '': { reportRecipients: [ANONYMIZED_VALUE] } },
    })
  })

  it('keeps the placeholder for a name without identifier, or whose identifier is free text like the id of a tag', () => {
    assert.deepEqual(anonymizeFreeText({ args: { name_label: 'prod-db', uuid: '' } }), {
      args: { name_label: ANONYMIZED_VALUE, uuid: '' },
    })
    assert.deepEqual(redactConfigEntry('tags', [{ id: 'prod', name: 'prod', color: '#fff' }], true), [
      { id: ANONYMIZED_VALUE, name: ANONYMIZED_VALUE, color: '#fff' },
    ])
  })

  it('anonymizes config entries, including the labels of servers', () => {
    const [server] = redactConfigEntry(
      'xenServers',
      [{ id: 's1', host: '10.0.0.1', label: 'lab', username: 'root', password: 'pass' }],
      true
    ) as Record<string, string>[]
    assert.equal(server.label, 's1')
    assert.equal(server.username, ANONYMIZED_VALUE)
    assert.equal(server.host, '10.0.0.1')
    assert.equal(server.password, OBFUSCATED_VALUE)
    assert.deepEqual(redactConfigEntry('users', [{ id: 'u', email: 'alice@example.org', pw_hash: 'h' }], true), [
      { id: 'u', email: 'u', pw_hash: OBFUSCATED_VALUE },
    ])
  })

  it('anonymizes XAPI records but not their identifiers, codes and XO settings', () => {
    assert.deepEqual(
      redactXapiRecord(
        'VM',
        {
          uuid: 'u',
          name_label: 'prod-db',
          name_description: '',
          tags: ['prod'],
          other_config: { 'xo:backup:vm': 'x' },
        },
        true
      ),
      {
        uuid: 'u',
        name_label: 'u',
        name_description: '',
        tags: [ANONYMIZED_VALUE],
        other_config: { 'xo:backup:vm': 'x' },
      }
    )
    assert.deepEqual(redactXapiRecord('message', { name: 'VM_STARTED', body: 'VM prod-db started' }, true), {
      name: 'VM_STARTED',
      body: ANONYMIZED_VALUE,
    })
    assert.deepEqual(
      redactXapiRecord('subject', { subject_identifier: 'S-1', other_config: { 'subject-name': 'alice' } }, true),
      { subject_identifier: 'S-1', other_config: { 'subject-name': ANONYMIZED_VALUE } }
    )
    assert.equal(redactXapiRecord('VM', { name_label: 'prod-db' }).name_label, 'prod-db')
  })

  it('keeps the name of a pool, in its record and in the copies of it', () => {
    assert.deepEqual(
      redactXapiRecord('pool', { uuid: 'pool-uuid', name_label: 'lab', name_description: 'main site' }, true),
      { uuid: 'pool-uuid', name_label: 'lab', name_description: ANONYMIZED_VALUE }
    )
    // log of a metadata backup
    assert.deepEqual(
      anonymizeTask({
        data: {
          pool: { uuid: 'pool-uuid', name_label: 'lab', tags: ['prod'] },
          poolMaster: { uuid: 'host-uuid', name_label: 'node1' },
        },
      }),
      {
        data: {
          pool: { uuid: 'pool-uuid', name_label: 'lab', tags: [ANONYMIZED_VALUE] },
          poolMaster: { uuid: 'host-uuid', name_label: 'host-uuid' },
        },
      }
    )
    // not a record: nothing to keep inside a free text field
    assert.deepEqual(anonymizeTask({ tags: { pool: { name_label: 'lab' } } }), {
      tags: { pool: { name_label: ANONYMIZED_VALUE } },
    })
  })

  it('replaces the serialized copies of a VM record', () => {
    assert.deepEqual(
      redactXapiRecord(
        'VM',
        {
          uuid: 'u',
          last_booted_record: "(('name_label' 'prod-db'))",
          snapshot_metadata: "(('name_label' 'prod-db'))",
        },
        true
      ),
      { uuid: 'u', last_booted_record: ANONYMIZED_VALUE, snapshot_metadata: ANONYMIZED_VALUE }
    )
  })

  it('anonymizes the job and user names of tasks and logs, including the user name repeated in the message', () => {
    assert.deepEqual(anonymizeTask({ properties: { name: 'backup run', jobId: 'j1', jobName: 'nightly' } }), {
      properties: { name: 'backup run', jobId: 'j1', jobName: 'j1' },
    })
    assert.deepEqual(
      anonymizeTask({
        message: 'alice@example.org | vm.start({"id":"vm-1"}) [3ms] =!> Error: nope',
        data: { userId: 'u1', userName: 'alice@example.org', method: 'vm.start' },
      }),
      {
        message: 'u1 | vm.start({"id":"vm-1"}) [3ms] =!> Error: nope',
        data: { userId: 'u1', userName: 'u1', method: 'vm.start' },
      }
    )
    assert.deepEqual(
      anonymizeTask({ message: 'alice@example.org | vm.start() =!> Error', data: { userName: 'alice@example.org' } }),
      {
        message: `${ANONYMIZED_VALUE} | vm.start() =!> Error`,
        data: { userName: ANONYMIZED_VALUE },
      }
    )
    // an empty user name must not be searched in the message
    assert.equal(anonymizeTask({ message: 'backup', data: { userName: '' } }).message, 'backup')
  })

  it('anonymizes the RPU trace lines, keeping the name of the pool', () => {
    assert.deepEqual(
      parseRpuTraceLine('{"properties":{"name":"Rolling pool update","poolName":"lab","hostname":"node1"}}', true),
      { data: { properties: { name: 'Rolling pool update', poolName: 'lab', hostname: ANONYMIZED_VALUE } } }
    )
  })

  it('anonymizes the backup archives but not what identifies them', () => {
    const vmArchive = {
      id: 'br//xo-vm-backups/vm-uuid/20261209T112012Z.json',
      backupRepository: 'br',
      disks: [
        { id: '/xo-vm-backups/vm-uuid/vdis/job/vdi-uuid/20261209T112012Z.vhd', name: 'system', uuid: 'vdi-uuid' },
      ],
      jobId: 'job',
      mode: 'delta',
      tags: ['prod'],
      timestamp: 1,
      type: 'xo-vm-backup',
      vm: { uuid: 'vm-uuid', name_label: 'web', name_description: 'front', tags: ['prod'] },
    }
    assert.deepEqual(redactBackupArchive(vmArchive), vmArchive)
    assert.deepEqual(redactBackupArchive(vmArchive, true), {
      ...vmArchive,
      disks: [{ ...vmArchive.disks[0], name: vmArchive.disks[0].id }],
      tags: [ANONYMIZED_VALUE],
      vm: { uuid: 'vm-uuid', name_label: 'vm-uuid', name_description: ANONYMIZED_VALUE, tags: [ANONYMIZED_VALUE] },
    })

    const poolArchive = {
      id: 'br/xo-pool-metadata-backups/schedule/pool-uuid/20261209T112012Z',
      jobId: 'job',
      jobName: 'nightly',
      pool: { uuid: 'pool-uuid', name_label: 'lab' },
      poolMaster: { uuid: 'host-uuid', hostname: 'node1', name_label: 'node1' },
      scheduleId: 'schedule',
      scheduleName: 'at night',
      type: 'xo-pool-metadata-backup',
    }
    assert.deepEqual(redactBackupArchive(poolArchive, true), {
      ...poolArchive,
      jobName: 'job',
      // the name of the pool is kept
      pool: { uuid: 'pool-uuid', name_label: 'lab' },
      poolMaster: { uuid: 'host-uuid', hostname: ANONYMIZED_VALUE, name_label: 'host-uuid' },
      scheduleName: ANONYMIZED_VALUE,
    })
  })
})
