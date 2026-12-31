import type { FrontXoPool } from '@/modules/pool/remote-resources/use-xo-pool-collection.ts'

export const SUPPORT_BUNDLE_GROUPS = [
  'pools',
  'vms',
  'xapiMessages',
  'tasks',
  'backups',
  'backupArchives',
  'users',
  'plugins',
  'misc',
] as const

export type SupportBundleGroup = (typeof SUPPORT_BUNDLE_GROUPS)[number]

export type SupportBundlePayload = {
  passphrase: string
  anonymize: boolean
  groups: SupportBundleGroup[]
  // All pools when omitted
  pools?: FrontXoPool['id'][]
  // Timestamp in milliseconds, all tasks when omitted
  tasksSince?: number
}
