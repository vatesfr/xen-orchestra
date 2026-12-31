import { isExportSensitiveParam, OBFUSCATED_VALUE, obfuscate, redact } from '@vates/obfuscate'
import { format, parse } from 'xo-remote-parser'

import type { SupportBundleGroup } from './support-bundle.type.mjs'

// shorter secrets (e.g. `true`, `1234`) would match unrelated values, their absence is not checked
const MIN_CHECKED_SECRET_LENGTH = 6

// authTokens are useless in a support bundle, ACLs will be handled by the REST API RBAC
export const CONFIG_ENTRIES_BY_GROUP: Partial<Record<SupportBundleGroup, string[]>> = {
  pools: ['xenServers'],
  backups: ['jobs', 'schedules', 'remotes', 'proxies'],
  users: ['users', 'groups'],
  plugins: ['plugins'],
  misc: ['tags', 'cloudConfigs', 'ipPools', 'resourceSets'],
}

// always read, even when not exported, to know the secrets that must not leak
export const SECRET_SOURCE_CONFIG_ENTRIES = ['xenServers', 'remotes', 'proxies', 'plugins', 'users']

const VM_XAPI_TYPES = new Set([
  'crashdump',
  'pvs_proxy',
  'vbd',
  'vbd_metrics',
  'vdi',
  'vgpu',
  'vif',
  'vif_metrics',
  'vm',
  'vm_appliance',
  'vm_guest_metrics',
  'vm_metrics',
  'vmpp',
  'vmss',
  'vtpm',
  'vusb',
])
const EXCLUDED_XAPI_TYPES = new Set(['event', 'secret', 'session'])

export function getXapiTypeGroup(type: string): SupportBundleGroup | undefined {
  const lcType = type.toLowerCase()
  if (EXCLUDED_XAPI_TYPES.has(lcType)) {
    return undefined
  }
  if (lcType === 'message') {
    return 'xapiMessages'
  }
  return VM_XAPI_TYPES.has(lcType) ? 'vms' : 'pools'
}

type ConfigItem = Record<string, unknown>

export const ANONYMIZED_VALUE = '[redacted]'

// keys of the fields written by humans, in XAPI records, tasks and RPU traces
// the name of a pool is kept, it is useful to debug: no `poolName` here
const FREE_TEXT_KEYS = new Set([
  'body', // XAPI messages
  'email',
  'hostname',
  'jobName', // tasks and backup logs
  'name_description',
  'name_label',
  'reportRecipients',
  'tags',
  'userName', // API error logs
  'username',
])
// free-text fields specific to a XAPI type
const XAPI_TYPE_FREE_TEXT_KEYS: Record<string, ReadonlySet<string>> = {
  // name, display name and UPN of the AD/LDAP user
  subject: new Set([...FREE_TEXT_KEYS, 'other_config']),
  // serialized copies of the VM record: name, description, tags…
  vm: new Set([...FREE_TEXT_KEYS, 'last_booted_record', 'snapshot_metadata']),
}
// `name` is only free text in the XO configuration: the `name` of a XAPI message is a code (e.g. `VM_STARTED`)
const CONFIG_FREE_TEXT_KEYS = new Set([...FREE_TEXT_KEYS, 'label', 'name'])
// the name of an object is replaced by its identifier, found next to it: objects stay distinguishable, and the
// customer can tell which one it is
const ID_KEY_BY_NAME_KEY = new Map([
  ['email', 'id'],
  ['jobName', 'jobId'],
  ['label', 'id'],
  ['name', 'id'],
  ['name_label', 'uuid'],
  ['userName', 'userId'],
])
// key of the record of a pool, in the metadata backup archives and logs
const POOL_RECORD_KEY = 'pool'

/** identifier replacing the name under `nameKey` of an object, `undefined` when it has none */
function getIdOfNamedObject(
  object: Record<string, unknown>,
  nameKey: string,
  keys: ReadonlySet<string>
): string | undefined {
  const idKey = ID_KEY_BY_NAME_KEY.get(nameKey)
  // an identifier which is itself free text is not one, like the `id` of a tag which is its name
  if (idKey === undefined || !keys.has(nameKey) || keys.has(idKey)) {
    return
  }
  const id = object[idKey]
  return typeof id === 'string' && id !== '' ? id : undefined
}

/**
 * replaces the non-empty strings under the given keys, at any depth, keeping arrays and objects as they are
 *
 * the name of an object becomes its identifier when it has one, anything else becomes `ANONYMIZED_VALUE`
 *
 * the name of a pool is kept: `isPool` tells that `value` is the record of a pool
 *
 * not a leak search: a name copied in another field (e.g. an error message) is kept
 */
export function anonymizeFreeText<T>(
  value: T,
  keys: ReadonlySet<string> = FREE_TEXT_KEYS,
  inside = false,
  isPool = false
): T {
  if (typeof value === 'string') {
    return (inside && value !== '' ? ANONYMIZED_VALUE : value) as T
  }
  if (Array.isArray(value)) {
    return value.map(item => anonymizeFreeText(item, keys, inside)) as T
  }
  if (typeof value === 'object' && value !== null) {
    const object = value as Record<string, unknown>
    return Object.fromEntries(
      Object.entries(object).map(([key, item]) => {
        if (isPool && key === 'name_label') {
          return [key, item]
        }
        const id = inside ? undefined : getIdOfNamedObject(object, key, keys)
        const isName = typeof item === 'string' && item !== ''
        if (isName && id !== undefined) {
          return [key, id]
        }
        return [key, anonymizeFreeText(item, keys, inside || keys.has(key), !inside && key === POOL_RECORD_KEY)]
      })
    ) as T
  }
  return value
}

function getLogUserName(log: Record<string, unknown>): unknown {
  const { data } = log
  return typeof data === 'object' && data !== null && 'userName' in data ? data.userName : undefined
}

/**
 * anonymizes a task or a log
 *
 * an API error log repeats its `userName` in its message (`<userName> | <method>(<params>) …`): this copy is replaced too
 */
export function anonymizeTask(task: Record<string, unknown>): Record<string, unknown> {
  const anonymized = anonymizeFreeText(task)
  const { message } = task
  const userName = getLogUserName(task)
  const anonymizedUserName = getLogUserName(anonymized)
  // an empty string would match everywhere
  if (
    typeof userName !== 'string' ||
    userName === '' ||
    typeof anonymizedUserName !== 'string' ||
    typeof message !== 'string'
  ) {
    return anonymized
  }
  return { ...anonymized, message: message.replaceAll(userName, anonymizedUserName) }
}

// `name` of the disks of a VM backup, `scheduleName` of a metadata backup
const BACKUP_ARCHIVE_FREE_TEXT_KEYS = new Set([...CONFIG_FREE_TEXT_KEYS, 'scheduleName'])

/** archive as returned by `GET /rest/v0/backup-archives`, a pool metadata one embeds the records of its pool and master */
export function redactBackupArchive<T>(archive: T, anonymize = false): T {
  const redacted = redact(archive)
  return anonymize ? anonymizeFreeText(redacted, BACKUP_ARCHIVE_FREE_TEXT_KEYS) : redacted
}

function redactRemote(remote: ConfigItem): ConfigItem {
  const { url, options } = remote
  const redacted = redact(remote)
  if (typeof url === 'string') {
    // keep the URL structure (type, host, path…) so that the restored XO UI stays usable
    const parsedUrl = parse(url)
    redacted.url = parsedUrl.type === undefined ? OBFUSCATED_VALUE : format(obfuscate(parsedUrl))
  }
  // never mounted from a support bundle, whatever they contain
  if (options !== undefined) {
    redacted.options = OBFUSCATED_VALUE
  }
  return redacted
}

function redactWholeField(field: string) {
  return (item: ConfigItem): ConfigItem => {
    const redacted = redact(item)
    if (item[field] !== undefined) {
      redacted[field] = OBFUSCATED_VALUE
    }
    return redacted
  }
}

const CONFIG_ITEM_REDACTORS: Record<string, (item: ConfigItem) => ConfigItem> = {
  cloudConfigs: redactWholeField('template'),
  plugins: redactWholeField('configuration'),
  remotes: redactRemote,
  xenServers: redactWholeField('httpProxy'),
}

export function redactConfigEntry(entry: string, data: unknown, anonymize = false): unknown {
  const redactItem = CONFIG_ITEM_REDACTORS[entry]
  const redacted = redactItem === undefined || !Array.isArray(data) ? redact(data) : data.map(redactItem)
  if (!anonymize) {
    return redacted
  }
  // the `id` of a tag is its name
  return anonymizeFreeText(
    redacted,
    entry === 'tags' ? new Set([...CONFIG_FREE_TEXT_KEYS, 'id']) : CONFIG_FREE_TEXT_KEYS
  )
}

export function redactXapiRecord(
  type: string,
  record: Record<string, unknown>,
  anonymize = false
): Record<string, unknown> {
  const lcType = type.toLowerCase()
  const redacted = redact(record)
  // free-form, may contain cloud-init secrets or XO's own configuration
  const xenstoreData = record.xenstore_data
  if (lcType === 'vm' && typeof xenstoreData === 'object' && xenstoreData !== null) {
    redacted.xenstore_data = Object.fromEntries(Object.keys(xenstoreData).map(key => [key, OBFUSCATED_VALUE]))
  }
  if (!anonymize) {
    return redacted
  }
  return anonymizeFreeText(redacted, XAPI_TYPE_FREE_TEXT_KEYS[lcType] ?? FREE_TEXT_KEYS, false, lcType === 'pool')
}

function addSecret(secrets: Set<string>, value: unknown): void {
  if (typeof value === 'string') {
    // XAPI refs (e.g. `pool.repository_proxy_password`) point to `secret` records, which are collected separately
    if (value.length >= MIN_CHECKED_SECRET_LENGTH && value !== OBFUSCATED_VALUE && !value.startsWith('OpaqueRef:')) {
      secrets.add(value)
    }
  } else if (typeof value === 'object' && value !== null) {
    Object.values(value).forEach(item => addSecret(secrets, item))
  }
}

/** add every value stored under a sensitive key, at any depth */
export function collectSecrets(secrets: Set<string>, value: unknown): void {
  if (typeof value !== 'object' || value === null) {
    return
  }
  for (const [key, item] of Object.entries(value)) {
    if (isExportSensitiveParam(key)) {
      addSecret(secrets, item)
    } else {
      collectSecrets(secrets, item)
    }
  }
}

export function collectConfigSecrets(secrets: Set<string>, entry: string, data: unknown): void {
  collectSecrets(secrets, data)
  if (entry === 'remotes' && Array.isArray(data)) {
    for (const { url } of data as ConfigItem[]) {
      if (typeof url === 'string') {
        // SMB password, S3/Azure secret and encryption key are inside the URL
        collectSecrets(secrets, parse(url))
      }
    }
  }
}

export function collectXapiSecrets(secrets: Set<string>, type: string, record: Record<string, unknown>): void {
  if (type.toLowerCase() === 'secret') {
    addSecret(secrets, record.value)
  } else {
    collectSecrets(secrets, record)
  }
}

/**
 * replaces the secrets found in the strings of a value, at any depth, whatever the key
 *
 * for the copies `redact()` cannot know about, like an S3 access key identical to its secret key; keys are kept as is
 */
export function maskSecrets<T>(value: T, secrets: Iterable<string>): T {
  // longest first: a secret can contain another one
  const sortedSecrets = [...secrets].sort((a, b) => b.length - a.length)

  function mask(value: unknown): unknown {
    if (typeof value === 'string') {
      // split on the original string only, a secret must not be searched in the placeholder of another one
      return sortedSecrets
        .reduce(
          (parts, secret) =>
            parts.flatMap(part =>
              part === undefined
                ? [part]
                : part.split(secret).flatMap((text, i) => (i === 0 ? [text] : [undefined, text]))
            ),
          [value] as (string | undefined)[]
        )
        .map(part => part ?? OBFUSCATED_VALUE)
        .join('')
    }
    if (Array.isArray(value)) {
      return value.map(mask)
    }
    if (typeof value === 'object' && value !== null) {
      return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, mask(item)]))
    }
    return value
  }

  return mask(value) as T
}

// written by `openRpuTrace()` in xo-server/src/_rpuObservability.mjs: `<kind>-<poolId>-<timestamp>.<ext>`
const RPU_TRACE_FILE_RE = /^(?:rpu-finalize|rpu|rpr)-(.+)-\d{8}T\d{9}Z\.(?:ndjson|heartbeat\.json)$/

/** pool of an RPU/RPR trace or heartbeat file, `undefined` for any other file (e.g. a heartbeat being written) */
export function getRpuTracePoolId(fileName: string): string | undefined {
  return RPU_TRACE_FILE_RE.exec(fileName)?.[1]
}

export type RpuTraceLine = { data: unknown } | { raw: string }

/** a line of a trace file, kept as text when it is not valid JSON, like the last line of a trace cut by a crash */
export function parseRpuTraceLine(text: string, anonymize = false): RpuTraceLine {
  let data: unknown
  try {
    data = JSON.parse(text)
  } catch {
    return { raw: text }
  }
  const redacted = redact(data)
  return { data: anonymize ? anonymizeFreeText(redacted) : redacted }
}
