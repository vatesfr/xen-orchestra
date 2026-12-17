// Data model of the portal proof of concept. Mirrors director-design.md: everything here is either read from XO
// (users, groups, quotas, VMs) or stored in the Director database (organizations, classes, offerings, price grid).

export type ProjectRole = 'viewer' | 'member' | 'admin'
export type BillingMode = 'billing' | 'showback' | 'none'
export type VmState = 'running' | 'stopped' | 'pending-deletion'
export type ImageVersionState = 'draft' | 'current' | 'published' | 'retired'
export type OfferingFamily = 'general' | 'cpu' | 'memory'

export interface Branding {
  name: string
  themeClass: string
  supportUrl: string
  currency: string
}

export interface Organization {
  id: string
  name: string
  billingMode: BillingMode
  costCenter?: string
}

export interface SshKey {
  id: string
  title: string
  type: string
  fingerprint: string
}

export interface User {
  id: string
  name: string
  email: string
  isOrganizationAdmin: boolean
  sshKeys: SshKey[]
}

export interface Quota {
  instances?: number
  vcpus?: number
  memoryGiB?: number
  storageGiB?: number
  snapshots?: number
}

export interface Lifecycle {
  maxVmDays?: number
  defaultVmDays?: number
  maxSnapshotDays?: number
  defaultSnapshotDays?: number
  graceDays: number
}

export interface Project {
  id: string
  name: string
  description: string
  quota: Quota
  lifecycle: Lifecycle
  zoneId: string
  networkName: string
  storageClassId: string
  allowedVmClassIds: string[]
  imageIds: string[]
  members: { userId: string; role: ProjectRole }[]
}

export interface Zone {
  id: string
  name: string
}

/** VM class = tier. Backup policy and its cost are part of the tier (design §8.2). */
export interface VmClass {
  id: string
  name: string
  description: string
  backupPolicies: string[]
  vcpuHourRate: number
  memoryGiBHourRate: number
}

export interface StorageClass {
  id: string
  name: string
  diskGiBHourRate: number
  snapshotGiBHourRate: number
}

export interface Offering {
  id: string
  name: string
  family: OfferingFamily
  vcpus: number
  memoryGiB: number
  diskGiB: number
  vmClassId: string
  /** Manual override of the price derived from the classes */
  hourRateOverride?: number
}

export interface ImageVersion {
  id: string
  label: string
  state: ImageVersionState
  releasedAt: string
}

export interface Image {
  id: string
  name: string
  os: 'debian' | 'ubuntu' | 'alma' | 'windows'
  description: string
  agent: 'cloud-init' | 'cloudbase-init'
  defaultUser: string
  loginMethod: 'ssh-key' | 'password'
  minMemoryGiB: number
  minDiskGiB: number
  versions: ImageVersion[]
}

export interface Disk {
  id: string
  name: string
  sizeGiB: number
  isSystem: boolean
  createdAt: string
}

export interface Snapshot {
  id: string
  name: string
  createdAt: string
  expiresAt?: string
  /** Physical size of the snapshot node, frozen when taken (design §8.2, "delta" mode) */
  deltaGiB: number
}

export interface Instance {
  id: string
  name: string
  projectId: string
  state: VmState
  offeringId: string
  imageId: string
  imageVersionId: string
  vmClassId: string
  ipv4?: string
  createdAt: string
  expiresAt?: string
  /** Running hours since the start of the month (fixture; computed from hourly samples in the product) */
  runningHoursThisMonth: number
  disks: Disk[]
  snapshots: Snapshot[]
  lastBackupAt?: string
}

export type ActivityKind =
  | 'create'
  | 'start'
  | 'stop'
  | 'resize'
  | 'disk'
  | 'snapshot'
  | 'backup'
  | 'restore'
  | 'delete'
  | 'expire'

export interface ActivityEntry {
  id: string
  projectId: string
  at: string
  actor: string
  kind: ActivityKind
  message: string
}
