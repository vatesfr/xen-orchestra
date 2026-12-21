## Transport

The API is based on line-delimited [JSON-RPC
2.0](https://www.jsonrpc.org/specification) over HTTP.

### Authentication

A valid authentication token should be attached as a cookie to all HTTP
requests:

```http
POST /api/v1 HTTP/1.1
Cookie: authenticationToken=TN2YBOMYtXB_hHtf4wTzm9p5tTuqq2i15yeuhcz2xXM
```

The server will respond to an invalid token with a `401 Unauthorized` status.

The server can request the client to update its token with a `Set-Cookie` header:

```http
HTTP/1.1 200 OK
Set-Cookie: authenticationToken=KQxQdm2vMiv7jBIK0hgkmgxKzemd8wSJ7ugFGKFkTbs
```

### Remote Procedure Call

#### Request

A call is a JSON-RPC request over a POST HTTP request:

```http
POST /api/v1 HTTP/1.1
Host: proxy1.xo.company.tld
Content-Type: application/json
Content-Length: 69

{"id":0,"jsonrpc":"2.0","method":"task.getAll","params":{"limit":10}}
```

#### Response

##### JSON-RPC response

Plain JSON-RPC response

```http
HTTP/1.1 200 OK
Content-Type: application/json

{"id":0,"jsonrpc":"2.0","result": "toto"}
```

NDJSON Response

```http
HTTP/1.1 200 OK
Content-Type: application/json

{"id":0,"jsonrpc":"2.0","result":{"$responseType":"ndjson"}}
{"id":"task1"}
{"id":"task2"}
{"id":"task3"}
{"id":"task4"}
{"id":"task5"}
```

##### Binary response

```http
HTTP/1.1 200 OK
Content-Type: application/octet-stream

<Binary data>
```

## Methods

```ts
interface Remote {
  url: string
  options?: string
}

declare namespace system {
  function listMethods(): string[]
  function methodSignature(_: { name: string }): { params: { [string]: object } }
}

declare namespace event {
  interface Event {
    class: 'Task'
    operation: 'add' | 'mod' | 'del'
    snapshot: Task
  }

  function from(_: { token: string = ''; timeout?: number }): {
    events: Event[]
    token: string
  }
}

declare namespace backup {
  type SimpleIdPattern = { id: string | { __or: string[] } }

  interface BackupJob {
    id: string
    type: 'backup'
    compression?: 'native' | 'zstd' | ''
    mode: Mode
    name: string
    remotes?: SimpleIdPattern
    settings: $Dict<Settings>
    srs?: SimpleIdPattern
    type: 'backup'
    vms: Pattern
  }
  interface MetadataBackupJob {
    id: string
    name: string
    pools?: SimpleIdPattern
    remotes: SimpleIdPattern
    settings: Settings
    type: 'metadataBackup'
    xoMetadata?: string
  }

  interface Schedule {
    id: string
  }

  interface Xapi {
    allowUnauthorized: boolean
    credentials: object
    url: string
  }

  interface MountedDisk {
    // handle to pass to `unmountDisk`
    id: string
    // UUID of the SR introduced on the host
    srUuid: string
    // UUID of the VDI exposing the disk, read-only unless it is cached
    vdiUuid: string
    // IQN of the target serving the disk
    iqn: string
    // address of the portal, as advertised to the host
    address: string
    // port of the portal, ephemeral: one target per mount
    port: number
  }

  interface RestoreSizeEstimate {
    // bytes a restore would transfer: the data only, not the headers of the disk streams
    size: number
    // per disk, keyed by the uuid the disk has in the backup, empty for a full backup
    disks: Record<string, { method: 'transfer' | 'differential' | 'snapshot' | 'ignore' | 'live-mount'; size: number }>
  }

  // How much data `importVmBackup` would transfer with the same parameters, without restoring
  // anything. Exact at the time of the call: a differential restore depends on the snapshots
  // present on the destination pool then.
  function estimateVmBackupRestoreSize(_: {
    backupId: string
    remote: Remote
    settings?: { mapVdisSrs?: object; useDifferentialRestore?: boolean }
    srUuid: string
    xapi: Xapi
  }): RestoreSizeEstimate

  interface RestoredVm {
    // UUID of the restored VM
    id: string
    // bytes transferred
    size: number
    // disks live mounted instead of transferred, each attached to `hostId` (a host UUID)
    liveMounts: (MountedDisk & { hostId: string })[]
  }

  // `mapVdisSrs` gives a target per disk, keyed by the uuid the disk has in the backup:
  // `{ type: 'restore', sr?: string }`, `{ type: 'ignore' }`,
  // `{ type: 'live-mount', host: string, cacheSr?: string }`, or an SR uuid / `null` for the first
  // two, in the legacy shape. A live mounted disk is served by this proxy, like `mountDisk` does,
  // and outlives the restore: it is reported in `liveMounts`, and its `id` must be handed back to
  // `unmountDisk`. With `cacheSr`, it is cached and read/write, like `mountDisk` with `cacheSr`:
  // `vm` and `cacheXapi` are then required, as for `mountDisk`.
  function importVmBackup(_: {
    backupId: string
    cacheXapi?: Xapi
    remote: Remote
    settings?: { newMacAddresses?: boolean; mapVdisSrs?: object }
    srUuid: string
    vm?: string
    xapi: Xapi
    streamLogs: boolean = false
  }): RestoredVm // with `streamLogs`, an ndjson stream of the task logs, the result in the end one

  // Serve `disk` as an iSCSI LUN and attach it, as an SR, to `host` — a host of the pool `xapi`
  // points at. Without `cacheSr`, nothing is copied: every read goes straight to the backup
  // repository, and the LUN is write protected. Undone by `unmountDisk`.
  //
  // `xapiLabels` names the SR and the VDI attached to the host; `nameLabel`, which only names the
  // SR, is still accepted from older XOs.
  //
  // The portal handed to the host is this proxy's address as seen from it, auto-detected unless
  // `iscsi.advertisedAddress` is set in the proxy configuration.
  //
  // With `cacheSr`, the LUN is read/write: each block read is kept in a VDI of this SR, hot-plugged
  // onto this proxy's own VM `vm`, so the backup repository is read at most once per block, and the
  // writes land there too — the backup is never modified. That VDI is created with the mount and
  // destroyed with it, so what was written is lost on unmount. `cacheXapi` connects to the pool
  // running this proxy, which holds `cacheSr` and may differ from `xapi`'s; `cacheSr` must be
  // plugged on the host running this proxy. On a local SR, this proxy must not be migrated until the
  // mount is gone, since that VDI cannot follow it.
  //
  // There is no method to list the mounts: a proxy is driven by a single XO, which is the one
  // keeping track of them.
  function mountDisk(_: {
    cacheSr?: string
    cacheXapi?: Xapi
    disk: string
    host: string
    nameLabel?: string // deprecated, use `xapiLabels.srNameLabel`
    remote: Remote
    vm?: string
    xapi: Xapi
    xapiLabels?: { srNameLabel?: string; vdiNameLabel?: string; vdiNameDescription?: string }
  }): MountedDisk

  // Fails with a `noSuchObject` error (code 1, `data.type: 'live-mount'`) for an id this proxy does
  // not serve, e.g. after a restart: the caller can then forget it.
  function unmountDisk(_: { id: string })

  function listPoolMetadataBackups(_: { remotes: { [id: string]: Remote } }): {
    [remoteId: string]: { [poolUuid: string]: object[] }
  }

  function listVmBackups(_: { remotes: { [remoteId: string]: Remote }; vmId?: string }): {
    [remoteId: string]: { [vmUuid: string]: object[] }
  }

  // Reads the backup events which happened on the remote after `cursor`, reduced to the last event
  // of each backup, with the added and changed ones resolved to their current value.
  //
  // `cursor` is the opaque position to pass back on the next call; it is unchanged when nothing new
  // was read. `mustExist` makes a missing journal directory reject instead of returning no events,
  // for a caller which has already read real entries from it before.
  function listVmBackupsJournal(_: { remote: Remote; remoteId: string; cursor?: string; mustExist?: boolean }): {
    events: { event: 'add' | 'change' | 'del'; vmUuid: string; filename: string; backup?: object }[]
    cursor?: string
  }

  function listXoMetadataBackups(_: { remotes: { [id: string]: Remote } }): { [remoteId: string]: object[] }

  function run(_: {
    job: BackupJob | MetadataBackupJob
    remotes: { [id: string]: Remote }
    schedule: Schedule
    xapis?: { [id: string]: Xapi }
    recordToXapi?: { [recordUuid: string]: string }
    streamLogs: boolean = false
  }): string

  function restoreMetadataBackup(_: { backupId: string; remote: Remote; xapi: Xapi }): ReadableStream
}

declare namespace task {
  type Status = 'canceled' | 'failure' | 'interrupted' | 'pending' | 'skipped' | 'success'

  interface Task {
    data: any
    end?: number
    id: string
    start: number
    status: Status
    tasks?: Task[]
  }

  function cancel(_: { taskId: string })
  function destroy(_: { taskId: string })
  function get(_: { taskId: string }): string
  function getAll(): Task[]
}

declare namespace remote {
  function test(Remote): object
}
```
