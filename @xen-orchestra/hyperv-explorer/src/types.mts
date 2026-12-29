// the PowerShell channel the explorer is given, e.g. a WinRM client

export interface PowerShellResult {
  readonly exitCode: number
  readonly stdout: string
  readonly stderr: string
}

export interface PowerShellHost {
  runPowerShell(script: string, options?: { readonly signal?: AbortSignal }): Promise<PowerShellResult>
}

// shape of `HypervExplorer#getInventory()`, kept close to the one of `Esxi#getInventory()`

export type HypervHost = {
  computerName: string
  /** e.g. `Microsoft Windows Server 2022 Datacenter` */
  caption: string
  /** e.g. `10.0.20348` */
  version: string
  /** e.g. `20348` */
  build: string
  isClusterNode: boolean
  clusterName?: string
}

export type HypervSwitch = {
  id: string
  name: string
  /** `External`, `Internal` or `Private` */
  type: string
}

export type HypervDiskFormat = 'vhdx' | 'vhd' | 'vhdset'

export type HypervVmDisk = {
  /** `<controller type><controller number>:<location>`, e.g. `scsi0:1`, `ide0:0`: unique in a VM */
  key: string
  label: string
  /** `IDE` or `SCSI` */
  controllerType: string
  controllerNumber: number
  controllerLocation: number
  /** virtual size in bytes, unknown for a pass-through disk or when `error` is set */
  capacity?: number
  /** Windows paths on the host, from the base file down to the attached one; empty for a pass-through disk */
  chainPaths: string[]
  /** format of the attached file */
  format?: HypervDiskFormat
  /** a physical disk of the host is attached, there is no file */
  isPassThrough: boolean
  /** shared VHDX or VHD set: the disk supports persistent reservations */
  isShared: boolean
  /** why the host could not read the chain (missing file, unreachable share…): `chainPaths` then stops at the unreadable file */
  error?: string
}

export type HypervVmNic = {
  /** id of the adapter, stable across renames */
  key: string
  label: string
  /** `aa:bb:cc:dd:ee:ff`, absent when dynamic and not assigned yet (the VM has never been started) */
  macAddress?: string
  isDynamicMac: boolean
  /** absent when the adapter is not connected */
  switchId?: string
  switchName?: string
  /** access VLAN id, absent when untagged, trunk or private VLAN */
  vlan?: number
  /** as the guest reports them through the integration services, may be empty */
  ipAddresses: string[]
}

export type HypervPowerState = 'poweredOff' | 'poweredOn' | 'suspended'

export type HypervVm = {
  id: string
  name: string
  notes: string
  /** state as Hyper-V names it, e.g. `Running`, `Off`, `Saved`, `Paused` */
  state: string
  powerState: HypervPowerState
  generation: 1 | 2
  firmware: 'bios' | 'uefi'
  secureBoot: boolean
  cpus: number
  /** startup memory in bytes */
  memory: number
  checkpointCount: number
  currentCheckpointId?: string
  /** boot disk first, then by controller type, number and location */
  disks: HypervVmDisk[]
  nics: HypervVmNic[]
}

export type HypervInventory = {
  host: HypervHost
  switches: HypervSwitch[]
  vms: HypervVm[]
}

// shape of `HypervExplorer#getVmMetadata()`

export type HypervVhdFile = {
  path: string
  parentPath?: string
  /** `Dynamic`, `Fixed` or `Differencing` */
  vhdType: string
  fileSize: number
  /** virtual size in bytes */
  size: number
  blockSize: number
  logicalSectorSize: number
  physicalSectorSize: number
  diskIdentifier: string
}

export type HypervVmDiskMetadata = HypervVmDisk & {
  /** the files of `chainPaths`, in the same order */
  chain: HypervVhdFile[]
}

export type HypervCheckpoint = {
  id: string
  name: string
  parentCheckpointId?: string
  /** ISO 8601, UTC */
  creationTime: string
  /** `Standard`, `Production`… */
  checkpointType: string
}

export type HypervVmMetadata = Omit<HypervVm, 'disks'> & {
  disks: HypervVmDiskMetadata[]
  checkpoints: HypervCheckpoint[]
}

export type HypervCreatedCheckpoint = {
  id: string
  name: string
}
