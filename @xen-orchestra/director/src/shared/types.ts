// Shapes returned by the Director API (server/api.mjs)

export interface Group {
  id: string
  name: string
  path: string
  organization: string
  project: string
}

export interface Me {
  id: string
  name: string
  email?: string
  groups: Group[]
  /** member of the Keycloak group of Director's provider administrators */
  isProviderAdmin: boolean
}

export interface CatalogImage {
  id: string
  name: string
  description: string
  defaultUser: string
}
export interface CatalogSize {
  id: string
  name: string
  vcpus: number
  memoryGiB: number
  diskGiB: number
}
export interface CatalogTier {
  id: string
  name: string
  description: string
}
export interface CatalogNetwork {
  id: string
  name: string
}
export interface Pricing {
  version: number
  currency: string
  rates: { vcpuHour: number; memoryGibHour: number; storageGibHour: Record<string, number> }
}
export interface Catalog {
  images: CatalogImage[]
  sizes: CatalogSize[]
  tiers: CatalogTier[]
  networks: CatalogNetwork[]
  pricing: Pricing
}

/** Subset of the XO VM object the portal reads */
export interface Instance {
  id: string
  name_label: string
  power_state: 'Running' | 'Halted' | 'Paused' | 'Suspended'
  CPUs: { number: number; max: number }
  memory: { size: number; dynamic?: [number, number] }
  creation?: { date?: string; group?: string; user?: string }
  mainIpAddress?: string
  addresses?: Record<string, string>
  startTime?: number | null
}

export interface UsageInstance {
  vm_uuid: string
  vm_name: string
  running_hours: number
  vcpu_hours: number
  memory_gib_hours: number
  storage_gib_hours: Record<string, number>
  cost: number
}

export interface Usage {
  group: string
  month: string
  currency: string
  instances: UsageInstance[]
  daily: { day: string; cost: number }[]
}

/** An image published in XO (tag `director:image=<image>` on its templates) and its presentation in Director */
export interface ImageProfile {
  name: string
  description: string
  defaultUser: string
  minMemoryGiB: number
  order: number
  enabled: boolean
}
export interface AdminImage {
  image: string
  copies: { template: string; templateName: string; pool: string; templateSr?: string; diskBytes?: number }[]
  profile?: ImageProfile
}
