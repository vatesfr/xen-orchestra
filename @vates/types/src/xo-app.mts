import type { EventEmitter, Readable } from 'node:stream'
import type {
  AnyXoJob,
  AnyXoLog,
  NonXapiXoRecord,
  XoBackupDiskPartition,
  XapiXoRecord,
  XoAuthenticationToken,
  XoBackupRepository,
  XoBrowserMediaSession,
  XoConfigBackupArchive,
  XoGroup,
  XoHost,
  XoMetadataBackupJob,
  XoMirrorBackupJob,
  XoNetwork,
  XoPlugin,
  XoPool,
  XoPoolBackupArchive,
  XoProxy,
  XoSchedule,
  XoServer,
  XoSr,
  XoTask,
  XoUser,
  XoVdi,
  XoVif,
  XoVm,
  XoVmBackupArchive,
  XoVmBackupJob,
  XoVmTemplate,
} from './xo.mjs'
import { VatesTask } from './lib/vates-task.mjs'
import type { PluginRestRouteDefinition } from './lib/rest-api.mjs'
import type { VmwareInventory } from './lib/xen-orchestra-vmware-explorer.mjs'
import type { XoV2vStatus } from './lib/xen-orchestra-v2v.mjs'
import type { RPU_RECOVERY_STEP_NAME } from './common.mjs'
import {
  EditVifProps,
  Xapi,
  XapiHostStats,
  XapiPoolStats,
  XapiStatsGranularity,
  XapiVmStats,
  XenApiGpuGroupWrapped,
  XenApiHostWrapped,
  XenApiMessageWrapped,
  XenApiNetworkWrapped,
  XenApiPbdWrapped,
  XenApiPciWrapped,
  XenApiPgpuWrapped,
  XenApiPifWrapped,
  XenApiPoolWrapped,
  XenApiSmWrapped,
  XenApiSrWrapped,
  XenApiVbdWrapped,
  XenApiVdiWrapped,
  XenApiVgpuTypeWrapped,
  XenApiVgpuWrapped,
  XenApiVifWrapped,
  XenApiVmWrapped,
  XenApiVtpmWrapped,
  XoAclBasePrivilege,
  XoAclRole,
  XoGroupRole,
  XoUserRole,
} from './index.mjs'

type FeatureCode =
  | 'BACKUP.DELTA'
  | 'BACKUP.DELTA_REPLICATION'
  | 'BACKUP.FULL'
  | 'BACKUP.HEALTHCHECK'
  | 'BACKUP.METADATA'
  | 'BACKUP.MIRROR'
  | 'BACKUP.WITH_RAM'
  | 'BACKUP.SMART_BACKUP'
  | 'BACKUP.S3'
  | 'DOCKER'
  | 'EXPORT.XVA'
  | 'LIST_MISSING_PATCHES'
  | 'POOL_EMERGENCY_SHUTDOWN'
  | 'RBAC'
  | 'ROLLING_POOL_UPDATE'
  | 'ROLLING_POOL_REBOOT'
  | 'SMART_REBOOT'
  | 'WARM_MIGRATION'
  | 'PLUGIN.OPENMETRICS'

type XapiRecordByXapiXoRecord = {
  gpuGroup: XenApiGpuGroupWrapped
  host: XenApiHostWrapped
  message: XenApiMessageWrapped
  network: XenApiNetworkWrapped
  PBD: XenApiPbdWrapped
  PCI: XenApiPciWrapped
  PGPU: XenApiPgpuWrapped
  PIF: XenApiPifWrapped
  pool: XenApiPoolWrapped
  SR: XenApiSrWrapped
  SM: XenApiSmWrapped
  VBD: XenApiVbdWrapped
  VDI: XenApiVdiWrapped
  'VDI-snapshot': XenApiVdiWrapped
  'VDI-unmanaged': XenApiVdiWrapped
  vgpu: XenApiVgpuWrapped
  vgpuType: XenApiVgpuTypeWrapped
  VIF: XenApiVifWrapped
  VM: XenApiVmWrapped
  'VM-controller': XenApiVmWrapped
  'VM-snapshot': XenApiVmWrapped
  'VM-template': XenApiVmWrapped
  VTPM: XenApiVtpmWrapped
}

type LicenseProductId =
  | 'premium'
  | 'xcpng-enterprise'
  | 'xcpng-standard'
  | 'xo-proxy'
  | 'xosan.trial'
  | 'xostor'
  | 'xostor.trial'
type LicenseProductType = 'xo' | 'xoproxy' | 'xcpng' | 'xosan' | 'xostor'

type License = {
  id: string
  type: 'license'
  created: number
  licenseType: 'unit'
  productId: LicenseProductId
  tags: string[]
  expires?: number
  boundObjectId?: string
  bindDate?: number
  buyer?: { token: string; email: string }
  history?: { date: number; boundObjectId: string }[]
  rebound?: number
  productTypes?: LicenseProductType[]
  bundleInfo?: { name: string; id: string }
}

export type PoolRollingUpdateRecoveryStep = {
  status: 'pending' | 'running' | 'observed-succeeded' | 'failed' | 'not-needed'
  startedAt?: string
  finishedAt?: string
}

/** error serialized by the recovery recorder: secret-looking keys are redacted */
export type PoolRollingUpdateRecoveryError = {
  name?: string
  message?: string
  stack?: string
  code?: string | number
  [key: string]: unknown
}

export type PoolRollingUpdateRecoveryHost = {
  /** `interrupted`: left in progress by a run that is over */
  status: 'pending' | 'running' | 'interrupted' | 'succeeded' | 'failed' | 'not-needed'
  steps: Record<RPU_RECOVERY_STEP_NAME, PoolRollingUpdateRecoveryStep>
  lastError: PoolRollingUpdateRecoveryError | null
}

/** a VM the last migrate back of the run could not bring to its original host */
export type PoolRollingUpdateRecoveryVmConflict = {
  vmId: XoVm['id']
  /** unknown for a VM deleted before the run could read it */
  vmName?: string
  /** UUID of the host the VM was running on before the run */
  hostId: XoHost['id']
  /** `stopped` and `deleted`: left to the operator; `migration-failed`: retried by a resume */
  reason: 'stopped' | 'deleted' | 'migration-failed'
  /** XAPI error of the last migration, `migration-failed` only */
  message?: string
}

/** what an operator changed, since the run, on a setting the run left changed or on an object of the run */
export type PoolRollingUpdateRecoveryOperatorChange = {
  /** `haHeartbeatSr`: a heartbeat SR needed to enable HA again no longer exists */
  type: 'ha' | 'autoPowerOn' | 'wlb' | 'schedule' | 'haHeartbeatSr' | 'host' | 'vm'
  /** pool, schedule, SR, host or VM UUID */
  id: string
  /** schedules enabled again only */
  name?: string
  /** `disabled` as the run left it, `present` for a heartbeat SR, a host or a VM */
  expected: 'disabled' | 'present'
  /** `missing` for a deleted schedule, heartbeat SR, host or VM */
  observed: 'enabled' | 'missing'
}

/** hosts resumes added to the plan of the run: patches released since it started, or hosts new to the pool */
export type PoolRollingUpdateRecoveryPlanChange = {
  /** the last resume which added hosts */
  attempt: number
  /** UUIDs of hosts the run did not plan to update, or had finished, added by any resume */
  addedHostIds: XoHost['id'][]
}

/** what a run which is over changed and left unrestored, compared with the current state of the pool */
export type PoolRollingUpdateRecoveryUnrestoredItem = {
  /** `vm`: running away from its original host; `haltedPinnedVm`: shut down by the run, still halted */
  type: 'ha' | 'autoPowerOn' | 'wlb' | 'loadBalancer' | 'schedule' | 'host' | 'vm' | 'haltedPinnedVm'
  /** pool, schedule, host or VM UUID, `load-balancer` for the load balancer */
  id: string
  /** schedules, hosts and VMs only */
  name?: string
  /**
   * whether it can be restored now. `false` for a host updated but not rebooted, which stays disabled until a
   * resume finishes it, for the VMs of such a host, for a VM to start on a host which left the pool, and for HA
   * when its heartbeat SRs are unknown
   */
  restorable: boolean
}

export type PoolRollingUpdateRecoveryRun = {
  runId: string
  poolId: XoPool['id']
  /** `awaiting-acceptance`: a resume found operator changes and waits for them to be accepted */
  status:
    | 'preparing'
    | 'running'
    | 'interrupted'
    | 'resuming'
    | 'failed'
    | 'cleaning'
    | 'succeeded'
    | 'awaiting-acceptance'
  startedAt: string
  updatedAt: string
  finishedAt?: string
  interruptedAt?: string
  taskId?: XoTask['id']
  variant?: 'xcp' | 'xs-cdn'
  /** 1 for the first attempt, incremented by each resume of the run */
  attempt?: number
  /** whether a resume would be accepted: run failed, interrupted or awaiting the acceptance of operator changes */
  resumable?: boolean
  hostOrder?: XoHost['id'][]
  hosts: Record<XoHost['id'], PoolRollingUpdateRecoveryHost>
  lastError: PoolRollingUpdateRecoveryError | null
  /** VM UUID -> UUID of the host it must be started on */
  haltedPinnedVms: Record<XoVm['id'], XoHost['id']>
  vmConflicts: PoolRollingUpdateRecoveryVmConflict[]
  /** found by the last resume, the run stays `awaiting-acceptance` until they are accepted */
  operatorChanges: PoolRollingUpdateRecoveryOperatorChange[]
  /** absent when no resume changed the plan */
  planChange?: PoolRollingUpdateRecoveryPlanChange
  /** empty while the run is live, absent when the current state of the pool could not be read */
  unrestoredItems?: PoolRollingUpdateRecoveryUnrestoredItem[]
}

/** record unreadable or of an unknown schema version: recovery needs a human */
export type PoolRollingUpdateRecoveryBlocked = {
  poolId?: XoPool['id']
  runId?: string
  status: 'blocked'
  blockedReason: string
}

export type PoolRollingUpdateRecovery = PoolRollingUpdateRecoveryRun | PoolRollingUpdateRecoveryBlocked

/** an `hvm_serial` refused by an updated host */
export type InvalidHvmSerial = {
  /** where the value comes from */
  field: 'platform' | 'other_config'
  value: string
  /** to run on a host of the pool to remove every refused value of the VM */
  commands: string[]
}

/** what a check of the precheck concerns, with why for a VM which cannot be migrated */
export type PoolRollingUpdatePrecheckObject =
  | { type: 'host'; id: XoHost['id']; reason?: string }
  | { type: 'job'; id: string; reason?: string }
  | { type: 'pool'; id: XoPool['id']; reason?: string }
  | { type: 'schedule'; id: XoSchedule['id']; reason?: string }
  | { type: 'VM'; id: XoVm['id']; reason?: string; hvmSerial?: InvalidHvmSerial }

/** One check of the precheck of a rolling pool update. A check which does not apply to the pool is absent */
export type PoolRollingUpdatePrecheck = {
  /** stable identifier of the check */
  id: string
  /** `blocking`: the start refuses the pool, unless called with the option `liftedBy`. `info`: the start goes on */
  result: 'passed' | 'blocking' | 'info'
  /** option of the start which lifts a blocking check */
  liftedBy?: 'acceptCurrentStateAsBaseline' | 'bypassBackupCheck' | 'rebootVm' | 'shutdownPinnedVms'
  /** what the check concerns, empty when it passes */
  objects: PoolRollingUpdatePrecheckObject[]
}

/** A disk of a backup archive currently served as an iSCSI LUN */
export type BackupArchiveDiskMount = {
  /** Handle to pass to `unmountBackupArchiveDisk` */
  id: string
  /** UUID of the SR introduced on the host */
  srUuid: string
  /** UUID of the VDI exposing the backup disk, read-only unless it is cached */
  vdiUuid: string
  /** IQN of the target serving the disk */
  iqn: string
  /** Address of the portal, as advertised to the host */
  address: string
  /** Port of the portal (ephemeral, one target per mount) */
  port: number
}

type XoStoreRangeOptions = {
  gt?: string
  gte?: string
  lt?: string
  lte?: string
  limit?: number
  reverse?: boolean
}

// `@xen-orchestra/vmware-explorer` is not typed
export type EsxiConnectionParams = {
  /** `host` or `host:port` */
  host: string
  user: string
  password: string
  sslVerify: boolean
}

export type XoApp = EventEmitter & {
  hooks: EventEmitter
  _redis: {
    get(key: string): Promise<string | null>
    mSet(args: string[]): Promise<unknown>
    sMembers(key: string): Promise<string[]>
    sIsMember(key: string, member: string): Promise<boolean>
  }
  config: {
    get<T = string>(path: string): T
    getOptional<T = unknown>(path: string): T | undefined
    getOptionalDuration(path: string): number | undefined
    getGuiRoutes(): Promise<{
      default: {
        url: string
        path: string
      }
      v5?: {
        url: string
        path: string
      }
      v6?: {
        url: string
        path: string
      }
      [key: string]:
        | undefined
        | {
            url: string
            path: string
          }
    }>
  }

  objects: EventEmitter & {
    allIndexes: {
      type: {
        getEventEmitterByType(type: XapiXoRecord['type']): EventEmitter
      }
    }
  }

  tasks: EventEmitter & {
    abort(id: XoTask['id'], reason?: string, options?: { skipCleanup?: boolean }): Promise<void>
    clearLogs(): Promise<void>
    create: (params: { name: string; objectId?: string; type?: string }) => VatesTask
    deleteLog(id: XoTask['id']): Promise<void>
    get(id: XoTask['id']): Promise<XoTask>
    list(opts?: { filter?: string | ((obj: XoTask) => boolean); limit?: number }): AsyncGenerator<XoTask>
    watch(id: XoTask['id'], cb: (task: XoTask) => void): Promise<() => void>
  }
  apiContext: {
    user?: XoUser
    permission?: XoUser['permission'] | 'none' | null
  }
  backupLogsEe: EventEmitter

  // methods ------------
  allocIpAddresses(vifId: XoVif['id'], addAddresses?: string[], removeAddresses?: string[]): Promise<void>
  addAclV2GroupRole(groupId: XoGroup['id'], roleId: XoAclRole['id']): Promise<XoGroupRole>
  addAclV2UserRole(userId: XoUser['id'], roleId: XoAclRole['id']): Promise<XoUserRole>
  addUserToGroup: (userId: XoUser['id'], groupId: XoGroup['id']) => Promise<void>
  addApiMethod: <A extends unknown[], R>(
    name: string,
    method: (...args: A) => Promise<R>,
    //we use any since it is a legacy call, might be better typed in another pr
    info: {
      resolve?: any
      params?: any
    }
  ) => () => void // eslint-disable-line @typescript-eslint/no-explicit-any
  registerRestRoutes: (routes: PluginRestRouteDefinition[], base?: string) => () => void
  /* a plugin's guard on the hosts VMs start on or move to (checkPlacement), returns its removal */
  registerPlacementGuard: (guard: {
    name: string
    bypassRight: string
    check: (context: {
      operation: 'start' | 'resume' | 'migrate'
      vm: XoVm
      host: XoHost | undefined
      pool: XoPool
      vifNetworks: Record<XoVif['id'], XoNetwork['id']> | undefined
    }) => Promise<{ host?: XoHost; reason: string } | undefined>
    mayBypass: (context: { user: XoUser; pool: XoPool }) => Promise<boolean>
  }) => () => void
  authenticateUser: (
    credentials: { token?: string; username?: string; password?: string },
    userData?: { ip?: string },
    opts?: { bypassOtp?: boolean; bypassTaskCreation?: boolean }
  ) => Promise<{ bypassOtp: boolean; expiration: number; user: XoUser }>
  backupGuard(objectId: XapiXoRecord['id'], opts?: { bypassBackupCheck?: boolean; operation: string }): Promise<void>
  /* recreates the VIF with the new MAC address, returns its new ID (unchanged if the MAC address already matches) */
  changeVifMac(id: XoVif['id'], mac: string): Promise<XoVif['id']>
  /* Throw if no authorization */
  checkFeatureAuthorization(featureCode: FeatureCode): Promise<void>
  /* whether this machine can run the tools of an import from VMware */
  checkEsxiDependencies(): Promise<XoV2vStatus>
  /* throw if the user may not migrate this VM, with its firewall group tags, to another pool */
  checkMigration(user: XoUser | undefined, vm: XoVm, destinationPoolId: XoPool['id']): Promise<void>
  /*
   * throw if a placement guard (a plugin's: the firewall's) refuses to put the VM onto the host (none: the one XAPI
   * picks in the VM's pool), unless `bypass` is set by a user the guard allows (placementRefused, forbiddenOperation)
   */
  checkPlacement(params: {
    operation: 'start' | 'resume' | 'migrate'
    user: XoUser | undefined
    vm: XoVm
    host?: XoHost
    bypass?: boolean
    vifNetworks?: Record<XoVif['id'], XoNetwork['id']>
  }): Promise<void>
  /* throw if the user may not add or remove these tags on the object (tags reserved to the firewall) */
  checkTagsChange(
    user: XoUser | undefined,
    object: XapiXoRecord,
    change: { added?: string[]; removed?: string[] }
  ): Promise<void>
  /* Throw if the proxy cannot be reached */
  checkProxyHealth(id: XoProxy['id']): Promise<void>
  /** restores the archive on the SR, starts the restored VM to check it boots, then destroys it */
  checkVmBackupNg(
    backupId: XoVmBackupArchive['id'],
    srId: XoSr['id'],
    settings?: { mapVdisSrs?: Record<string, XoSr['id']> }
  ): Promise<void>
  /** restores the VM backup archive on the SR and returns the id of the restored VM */
  importVmBackupNg(
    backupId: XoVmBackupArchive['id'],
    srId: XoSr['id'],
    settings?: {
      additionalVmTag?: string
      /** restore target of each disk, keyed by the `disks[].uuid` of the archive */
      mapVdisSrs?: Record<
        string,
        | { type: 'restore'; sr?: XoSr['id'] }
        | { type: 'live-mount'; host: XoHost['id']; cacheSr?: XoSr['id'] }
        | { type: 'ignore' }
      >
      newMacAddresses?: boolean
      useDifferentialRestore?: boolean
      vmNamePrefix?: string
    }
  ): Promise<XoVm['id']>
  /* validate, apply and persist the configuration of a plugin */
  configurePlugin(id: string, configuration: unknown, mergeWithExisting?: boolean): Promise<void>
  /* connect a server (XCP-ng/XenServer) */
  connectXenServer(id: XoServer['id']): Promise<void>
  // TODO: replace all XoAclBasePrivilege with a more strict type. (discriminate union)
  createAclV2Privilege(
    privilege: Omit<XoAclBasePrivilege, 'id'>,
    options?: {
      force?: boolean
    }
  ): Promise<XoAclBasePrivilege>
  copyAclV2Role(
    id: XoAclRole['id'],
    params?: { name?: XoAclRole['name']; description?: XoAclRole['description'] }
  ): Promise<XoAclRole['id']>
  createAclV2Role(role: {
    name: XoAclRole['name']
    description?: XoAclRole['description']
    privileges?: Omit<XoAclBasePrivilege, 'id' | 'roleId'>[]
  }): Promise<XoAclRole>
  createApiConnection(remoteAddress: string): EventEmitter & {
    close(): void
    get<T = unknown>(key: string, defaultValue: unknown): T
    has(key: string): boolean
    set(key: string, value: unknown): void
    unset(key: string): void
  }
  createBackupNgJob<T extends XoVmBackupJob | XoMirrorBackupJob>(
    type: T['type'],
    props: Omit<T, 'id' | 'type'>,
    /** keyed by temporary IDs, which can be used as keys in `props.settings` */
    schedules?: Record<string, Pick<XoSchedule, 'cron' | 'enabled' | 'name' | 'timezone'>>
  ): Promise<T>
  createMetadataBackupJob(
    props: Omit<XoMetadataBackupJob, 'id' | 'type'>,
    /** keyed by temporary IDs, which can be used as keys in `props.settings` */
    schedules: Record<string, Pick<XoSchedule, 'cron' | 'enabled' | 'name' | 'timezone'>>
  ): Promise<XoMetadataBackupJob>
  createAuthenticationToken(opts: {
    client?: {
      id?: string
      [key: string]: unknown
    }
    description?: string
    expiresIn?: string | number
    userId: XoUser['id']
  }): Promise<XoAuthenticationToken>
  createRemote(params: {
    name: string
    options?: string
    proxy?: XoProxy['id']
    url: string
  }): Promise<XoBackupRepository>
  createSchedule(params: {
    cron: XoSchedule['cron']
    enabled: XoSchedule['enabled']
    jobId: XoSchedule['jobId']
    name?: XoSchedule['name']
    timezone?: XoSchedule['timezone']
    userId?: XoUser['id']
  }): Promise<XoSchedule>
  createUser(params: {
    firstname?: string
    lastname?: string
    name?: string
    password?: string
    username?: string
    [key: string]: unknown
  }): Promise<XoUser>
  deleteAclV2GroupRole(
    groupId: XoGroup['id'],
    roleId: XoAclRole['id'],
    opts?: { bypassAuthorization?: boolean }
  ): Promise<boolean>
  deleteAclV2Privilege(privilegeId: XoAclBasePrivilege['id'], options?: { force?: boolean }): Promise<boolean>
  deleteAclV2Role(roleId: XoAclRole['id'], options?: { force?: boolean }): Promise<boolean>
  deleteAuthenticationTokens(opts: { filter: Record<string, unknown> }): Promise<void>
  deleteGroup(id: XoGroup['id']): Promise<void>
  deleteMetadataBackup(id: XoConfigBackupArchive['id'] | XoPoolBackupArchive['id']): Promise<void>
  deleteSchedule(id: XoSchedule['id']): Promise<void>
  deleteUser(id: XoUser['id']): Promise<void>
  deleteVmBackupsNg(ids: XoVmBackupArchive['id'][], immediate?: boolean): Promise<void>
  detachHostFromPool(hostId: XoHost['id']): Promise<void>
  /* tags added and removed when `oldTags` are replaced by `newTags` */
  diffTags(oldTags: string[], newTags: string[]): { added: string[]; removed: string[] }
  createGroup(params: { name: string; provider?: string; providerGroup?: string }): Promise<XoGroup>
  disablePluginAutoload(id: XoPlugin['id']): Promise<void>
  /* disconnect a server (XCP-ng/XenServer) */
  disconnectXenServer(id: XoServer['id']): Promise<void>
  enablePluginAutoload(id: XoPlugin['id']): Promise<void>
  findEnabledScheduleSequenceFromSchedule(id: XoSchedule['id']): Promise<XoSchedule | undefined>
  getAclV2Privilege(id: XoAclBasePrivilege['id']): Promise<XoAclBasePrivilege>
  getAclV2Privileges(): Promise<XoAclBasePrivilege[]>
  getAclV2RolePrivileges(roleId: XoAclRole['id']): Promise<XoAclBasePrivilege[]>
  getAclV2Role(id: XoAclRole['id'], opts?: { bypassAuthorization?: boolean }): Promise<XoAclRole>
  deleteAclV2UserRole(
    userId: XoUser['id'],
    roleId: XoAclRole['id'],
    opts?: { bypassAuthorization?: boolean }
  ): Promise<boolean>
  deleteSchedule(id: XoSchedule['id']): Promise<void>
  getAclV2GroupRoles(
    groupId: XoGroup['id'],
    opts?: { bypassAuthorization?: boolean }
  ): Promise<Exclude<XoAclRole, { isTemplate: true }>[]>
  getAclV2Roles(): Promise<XoAclRole[]>
  getAclV2UserPrivileges(userId: XoUser['id']): Promise<XoAclBasePrivilege[]>
  getAclV2UserRoles(
    userId: XoUser['id'],
    opts?: { bypassAuthorization?: boolean; fromGroup?: boolean; fromUser?: boolean }
  ): Promise<XoAclRole[]>
  getAllGroups(): Promise<XoGroup[]>
  /** Also destroys the VM of the proxy, if any */
  destroyProxy(id: XoProxy['id']): Promise<void>
  getAllProxies(): Promise<XoProxy[]>
  getAllJobs<T extends AnyXoJob['type']>(type: T): Promise<Extract<AnyXoJob, { type: T }>[]>
  getAllJobs(type?: string): Promise<AnyXoJob[]>
  getPlugin(id: XoPlugin['id']): Promise<XoPlugin>
  getPlugins(): Promise<XoPlugin[]>
  getProxy(id: XoProxy['id']): Promise<XoProxy>
  /** Unlike getProxy, does not contact the appliance, to avoid waiting for timeout when unreachable */
  getProxyVmUuid(id: XoProxy['id']): Promise<XoVm['id'] | undefined>
  getProxyApplianceUpdaterState(id: XoProxy['id']): Promise<{ level: string; message: string; state: string }>
  updateProxy(
    id: XoProxy['id'],
    updates: { address?: string | null; authenticationToken?: string; name?: string; vmUuid?: XoVm['id'] | null },
    opts?: { requireAddressOrVm?: boolean }
  ): Promise<XoProxy>
  getRemote(id: XoBackupRepository['id']): Promise<XoBackupRepository>
  getAllRemotes(): Promise<XoBackupRepository[]>
  removeRemote(id: XoBackupRepository['id']): Promise<void>
  /** Also deletes the schedules of the job */
  removeJob(id: AnyXoJob['id']): Promise<void>
  getAllRemotesInfo(): Promise<
    Record<
      XoBackupRepository['id'],
      {
        size?: number
        used?: number
        available?: number
        encryption?: {
          algorithm: string
          isLegacy: boolean
          recommanded: string
        }
      }
    >
  >
  getAllSchedules(): Promise<XoSchedule[]>
  /** Every browser media session, whoever owns it; empty when the feature is disabled */
  getAllBrowserMediaSessions(): XoBrowserMediaSession[]
  getBrowserMediaSession(id: XoBrowserMediaSession['id']): XoBrowserMediaSession
  /**
   * Insert the ISO of a browser media session in the CD drive of a VM. Undone by `ejectBrowserMedia`,
   * or when the browser disconnects.
   *
   * `assertBrowserMediaInsertable` reports the predictable failures synchronously, e.g. before
   * starting a task.
   */
  insertBrowserMedia(params: { id: XoBrowserMediaSession['id']; vmId: XoVm['id'] }): Promise<{ vdiId: XoVdi['id'] }>
  assertBrowserMediaInsertable(params: { id: XoBrowserMediaSession['id']; vmId: XoVm['id'] }): void
  /** Eject the ISO of a browser media session, release its storage, and disconnect the browser */
  ejectBrowserMedia(id: XoBrowserMediaSession['id']): Promise<void>
  getAllUsers(opts?: { obfuscate?: boolean }): Promise<XoUser[]>
  getAllXenServers(): Promise<XoServer[]>
  getAuthenticationTokensForUser(userId: XoUser['id']): Promise<XoAuthenticationToken[]>
  /** Archive/host a live-mounted disk belongs to, as recorded by `mountBackupArchiveDisk` */
  getBackupArchiveDiskMountOwner(id: BackupArchiveDiskMount['id']): {
    archiveId: XoVmBackupArchive['id']
    hostId: XoHost['id']
    /** set when the disk is served by a proxy instead of this appliance */
    proxyId?: XoProxy['id']
  }
  getBackupNgLogs(): Promise<Record<string, AnyXoLog>>
  getBackupNgLogs(id: AnyXoLog['id']): Promise<AnyXoLog>
  /** Please use `REMOVE_CACHE_ENTRY` const to clear the cache */
  getBackupNgLogs(removeCacheEntry: {}): void
  /** Please use `REMOVE_CACHE_ENTRY` const to clear a cache entry */
  getBackupNgLogs(removeCacheEntry: {}, id: AnyXoLog['id']): void
  getBackupNgLogsSorted(opts: {
    after?: number
    before?: number
    filter: (log: AnyXoLog) => boolean
    limit?: number
  }): Promise<AnyXoLog[]>
  getGroup(id: XoGroup['id']): Promise<XoGroup>
  getHVSupportedVersions: undefined | (() => Promise<{ [key: XoHost['productBrand']]: string }>)
  getJob<T extends AnyXoJob>(id: T['id']): Promise<T>
  isJobSequence(job: AnyXoJob): boolean
  getObject: <T extends XapiXoRecord>(id: T['id'], type?: T['type'] | T['type'][]) => T
  getObjectsByType: <T extends XapiXoRecord>(
    type: T['type'],
    opts?: { filter?: string | ((obj: T) => boolean); limit?: number }
  ) => Record<T['id'], T> | undefined
  getTotalBackupSizeOnRemote(id: XoBackupRepository['id']): Promise<{ onDisk: number }>
  getSchedule(id: XoSchedule['id']): Promise<XoSchedule>
  getStore(namespace: string): Promise<{
    /** rejects with an error having `notFound: true` when the key does not exist */
    get(key: string): Promise<unknown>
    has(key: string): Promise<boolean>
    put(key: string, value: unknown): Promise<void>
    del(key: string): Promise<void>
    del(key: string, cb: (error?: Error | null) => void): void
    /** object mode stream of `{ key, value }` */
    createReadStream(opts?: XoStoreRangeOptions): Readable
    /** object mode stream of keys */
    createKeyStream(opts?: XoStoreRangeOptions): Readable
  }>
  getUser: (id: XoUser['id'], opts?: { obfuscate?: boolean }) => Promise<XoUser>
  getUserIdentityFields(): string[]
  getEsxiInventory(params: EsxiConnectionParams): Promise<VmwareInventory>
  getXapi(maybeId: XapiXoRecord['id'] | XapiXoRecord): Xapi
  getXapiHostStats: (hostId: XoHost['id'], granularity?: XapiStatsGranularity) => Promise<XapiHostStats>
  getXapiObject: <T extends XapiXoRecord>(
    maybeId: T['id'] | T,
    type: T['type'] | T['type'][]
  ) => XapiRecordByXapiXoRecord[T['type']]
  getXapiPoolStats(poolId: XoPool['id'], granularity?: XapiStatsGranularity): Promise<XapiPoolStats>
  getXapiVmStats: (vmId: XoVm['id'], granularity?: XapiStatsGranularity) => Promise<XapiVmStats>
  getXenServer(id: XoServer['id']): Promise<XoServer>
  /** the connection of the pool holding this object, which may not be connected */
  getXenServerIdByObject<T extends XapiXoRecord>(maybeId: T['id'] | T, type?: T['type'] | T['type'][]): XoServer['id']
  getXenServerWithCredentials(id: XoServer['id']): Promise<XoServer & { password: string }>
  getXoEventEmitterByType(type: string): EventEmitter
  hasFeatureAuthorization(featureCode: string): Promise<boolean>
  /* may the user do this action of the RBAC `firewall` resource on the pool's firewall (XO admin, RBAC privilege on the pool, or the legacy ACL that counts as it); no user: xo-server's own work, allowed */
  hasFirewallRight(
    user: XoUser | undefined,
    poolId: XoPool['id'],
    action: 'read' | 'publish' | 'membership' | 'quarantine:add' | 'quarantine:remove'
  ): Promise<boolean>
  hasObject<T extends XapiXoRecord>(id: T['id'], type: T['type']): boolean
  listBackupNgDiskPartitions(remoteId: XoBackupRepository['id'], diskId: string): Promise<XoBackupDiskPartition[]>
  listBackupNgPartitionFiles(
    remoteId: XoBackupRepository['id'],
    diskId: string,
    partitionId: string | undefined,
    path: string
    // keys ending in "/" are directories; files carry size (bytes) and mtime (epoch ms).
    // Values may be empty ({}) for directories or when served by an older proxy.
  ): Promise<Record<string, { size?: number; mtime?: number }>>
  fetchBackupNgPartitionFiles(
    remoteId: XoBackupRepository['id'],
    diskId: string,
    partitionId: string | undefined,
    paths: string[],
    format: string
  ): Promise<Readable>
  loadPlugin(id: XoPlugin['id']): Promise<void>
  listMetadataBackups(backupRepositoryIds: XoBackupRepository['id'][]): Promise<{
    xo: Record<XoBackupRepository['id'], XoConfigBackupArchive[]>
    pool: Record<XoBackupRepository['id'], Record<XoPool['id'], XoPoolBackupArchive[]>>
  }>
  /** restores the XO config or the metadata of a pool, depending on the archive; rejects if the XO config cannot be imported */
  restoreMetadataBackup(params: {
    id: XoConfigBackupArchive['id'] | XoPoolBackupArchive['id']
    poolUuid?: XoPool['uuid']
  }): Promise<void>
  /** `null` when the listing of a backup repository failed */
  listVmBackupsNg(
    backupRepositoryIds: XoBackupRepository['id'][],
    opts?: { _forceRefresh?: boolean; vmId?: XoVm['id'] }
  ): Promise<Record<XoBackupRepository['id'], Record<XoVm['id'], XoVmBackupArchive[]> | null>>
  /** imports one VM from VMware, resuming a previous partial import when possible, returns the UUID of the XCP-ng VM */
  migrationfromEsxi(
    params: EsxiConnectionParams & {
      sr: XoSr['id']
      network: XoNetwork['id']
      /** overrides `sr`, by disk node (e.g. `scsi0:0`) */
      disks?: Record<string, XoSr['id']>
      /** overrides `network`, by NIC device key (e.g. `4000`) */
      nics?: Record<string, XoNetwork['id']>
      template: XoVmTemplate['id']
      stopSource: boolean
      /** VMware moref of the VM */
      vm: string
      /** dock the guest once the import is complete, off by default. A failed docking does not fail the import */
      docking?: boolean
      /** start the VM once the import is complete, following the first boot of a docked guest, off by default */
      startVm?: boolean
    }
  ): Promise<XoVm['uuid']>
  /* moves the VIF to another network of its pool without changing its ID, then applies `props` to it */
  moveVifToNetwork(id: XoVif['id'], network: XoNetwork, props?: EditVifProps): Promise<void>
  /**
   * Serve one disk of a backup archive as an iSCSI LUN and attach it to `host`
   * as an SR, read-only unless `cacheSrId` is set. Undone by `unmountBackupArchiveDisk`.
   *
   * The LUN is served by whoever can read the backup repository: this appliance, or the proxy the
   * repository is linked to.
   */
  mountBackupArchiveDisk(params: {
    archiveId: XoVmBackupArchive['id']
    /**
     * SR of a VDI of the serving appliance, which the disk is materialized into as it is read and
     * which holds the writes; unset, nothing is cached and the mount is read-only. On a local SR,
     * the serving appliance must not be migrated while the mount lasts: the VDI cannot follow it
     */
    cacheSrId?: XoSr['id']
    /** One of the archive's `disks[].id` */
    diskId: string
    hostId: XoHost['id']
  }): Promise<BackupArchiveDiskMount>
  purgePluginConfiguration(id: XoPlugin['id']): Promise<void>
  pingRemote(id: XoBackupRepository['id']): Promise<{ success: true }>
  /**
   * Record the live mounts a proxy created by itself, while running a restore: they never went
   * through `mountBackupArchiveDisk`, so nothing else knows which proxy serves them.
   */
  registerProxyBackupArchiveDiskMounts(params: {
    archiveId: XoVmBackupArchive['id']
    /** as reported by the restore, each with the host it is attached to */
    mounts: { id: BackupArchiveDiskMount['id']; hostId: XoHost['id'] }[]
    proxyId: XoProxy['id']
  }): void
  /** Allow to add a new server in the DB (XCP-ng/XenServer) */
  registerXenServer(
    body: Pick<XoServer, 'host' | 'httpProxy' | 'label' | 'username'> & {
      allowUnauthorized?: XoServer['allowUnauthorized']
      password: string
      readOnly?: XoServer['readOnly']
    }
  ): Promise<XoServer>
  rollingPoolReboot(
    pool: XoPool,
    opts?: { bypassBackupCheck?: boolean; parentTask?: VatesTask; shutdownPinnedVms?: boolean }
  ): Promise<void>
  rollingPoolUpdate(
    pool: XoPool,
    opts?: {
      acceptCurrentStateAsBaseline?: boolean
      bypassBackupCheck?: boolean
      rebootVm?: boolean
      parentTask?: VatesTask
      shutdownPinnedVms?: boolean
    }
  ): Promise<void>
  getRollingUpdateRecovery(poolId: XoPool['id']): Promise<PoolRollingUpdateRecovery | undefined>
  getRollingUpdatePrecheck(poolId: XoPool['id']): Promise<PoolRollingUpdatePrecheck[]>
  finalizeRollingUpdate(pool: XoPool, opts?: { force?: boolean; parentTask?: VatesTask }): Promise<void>
  restoreRollingUpdateItem(
    pool: XoPool,
    opts: Pick<PoolRollingUpdateRecoveryUnrestoredItem, 'type' | 'id'> & { parentTask?: VatesTask }
  ): Promise<void>
  resumeRollingPoolUpdate(
    pool: XoPool,
    opts?: { acceptOperatorChanges?: boolean; bypassBackupCheck?: boolean; parentTask?: VatesTask }
  ): Promise<void>
  setVmResourceSet(vmId: XoVm['id'], resourceSetId: string | null, force?: boolean): Promise<void>
  shareVmResourceSet(vmId: XoVm['id']): Promise<void>
  /* remove from a new VM the firewall tags it inherited and the user may not add (never vdf:quarantine), before it can run; returns them */
  stripInheritedReservedTags(user: XoUser | undefined, vm: XenApiVmWrapped, inheritedTags?: string[]): Promise<string[]>
  /* stripInheritedReservedTags, destroying the new VM with its disks if the removal fails, then throwing its error */
  stripInheritedReservedTagsOrDestroy(
    user: XoUser | undefined,
    vm: XenApiVmWrapped,
    inheritedTags?: string[]
  ): Promise<string[]>
  removeUserFromGroup(userId: XoUser['id'], id: XoGroup['id']): Promise<void>
  runJob(job: AnyXoJob, schedule: XoSchedule): void
  runWithApiContext: (user: XoUser | undefined, fn: () => void) => Promise<unknown>
  testPlugin(id: XoPlugin['id'], data?: unknown): Promise<void>
  testRemote(
    id: XoBackupRepository['id']
  ): Promise<
    | { success: true; readRate: number; writeRate: number }
    | { success: false; step: string; file: string; error: unknown }
  >
  touchXoObject(type: string, id: NonXapiXoRecord['id']): Promise<void>
  /** Detach a disk mounted by `mountBackupArchiveDisk` and stop serving it */
  unmountBackupArchiveDisk(id: BackupArchiveDiskMount['id']): Promise<void>
  unloadPlugin(id: XoPlugin['id']): Promise<void>
  reclaimSpace(
    remoteId: XoBackupRepository['id'],
    opts?: { vmUuid?: XoVm['id']; merge?: boolean; remove?: boolean }
  ): Promise<{ vmUuid: string; success: boolean; merge?: boolean; size?: number; error?: string }[]>
  /** Remove a server from the DB (XCP-ng/XenServer) */
  unregisterXenServer(id: XoServer['id']): Promise<void>
  /**
   * Shallow merge of the properties into the existing job, a `null` value removes the property.
   */
  updateJob(job: { id: AnyXoJob['id']; [key: string]: unknown }, merge?: boolean): Promise<void>
  updateSchedule(params: {
    id: XoSchedule['id']
    cron?: XoSchedule['cron']
    enabled?: XoSchedule['enabled']
    jobId?: XoSchedule['jobId']
    name?: XoSchedule['name']
    timezone?: XoSchedule['timezone']
    userId?: XoUser['id']
  }): Promise<void>
  updateAuthenticationToken(
    properties: XoAuthenticationToken['id'] | { id: XoAuthenticationToken['id']; user_id?: XoUser['id'] },
    props: { description?: string | null }
  ): Promise<XoAuthenticationToken>
  updateUser(
    id: XoUser['id'],
    updates: {
      email?: string
      authProviders?: Record<string, string>
      firstname?: string
      lastname?: string
      /**
       * @deprecated
       */
      name?: string
      password?: string
      permission?: string
      preferences?: Record<string, unknown>
      username?: string
    }
  ): Promise<void>
  updateAclV2Privilege(
    privilegeId: XoAclBasePrivilege['id'],
    privilege: Partial<Omit<XoAclBasePrivilege, 'id' | 'roleId' | 'selector'>> & {
      selector?: XoAclBasePrivilege['selector'] | null
    }
  ): Promise<XoAclBasePrivilege>
  updateAclV2Role(
    roleId: XoAclRole['id'],
    role: {
      name?: XoAclRole['name']
      description?: XoAclRole['description'] | null
    },
    options?: {
      force?: boolean
    }
  ): Promise<XoAclRole>
  updateGroup(
    id: XoGroup['id'],
    updates: {
      name?: string
    }
  ): void
  updateRemote(
    id: XoBackupRepository['id'],
    params: {
      enabled?: boolean
      name?: string
      options?: string | null
      proxy?: XoProxy['id'] | null
      url?: string
    }
  ): Promise<XoBackupRepository>
  /** Throw if backup jobs are running on the proxy, unless ignored; `force` reboots the proxy VM */
  upgradeProxyAppliance(id: XoProxy['id'], opts: { force?: boolean; ignoreRunningJobs?: boolean }): Promise<void>
  getAllXapis(): Record<string, Xapi>
  getObjects(opts?: { filter?: Record<string, unknown>; limit?: number }): Record<string, XapiXoRecord>
  getLicenses(params?: { productType?: LicenseProductType }): Promise<License[]>
  bindLicense(params: { licenseId: string; boundObjectId: string }): Promise<License>
  unbindLicense(params: {
    productId: LicenseProductId
    boundObjectId: string
    licenseId: string
    data?: Record<string, string>
  }): Promise<License>
  verifyUserOtp(userId: XoUser['id'], otp: string): Promise<boolean>
}
