/**
 * `backupArchives`: the lists of the archives (VMs, XO configs and pool metadata) of the enabled backup repositories,
 * which may have to be read to list them. They are attached to the backup repositories of the `backups` group.
 */
export type SupportBundleGroup =
  | 'backupArchives'
  | 'backups'
  | 'misc'
  | 'plugins'
  | 'pools'
  | 'tasks'
  | 'users'
  | 'vms'
  | 'xapiMessages'

export type SupportBundleParams = {
  /**
   * used to encrypt the whole export (OpenPGP), to be sent separately
   *
   * @minLength 1
   */
  passphrase: string
  /**
   * replaces the fields written by humans (names, descriptions, tags, emails, XAPI message bodies…): the name of an
   * object by its identifier (e.g. the UUID of a VM), the other ones by a placeholder. The names of the pools are
   * kept.
   *
   * unlike the identified secrets, these values are NOT searched in the other fields: a name copied in an error
   * message or in an `other_config` is exported as is. UUIDs, addresses and other identifiers are always exported.
   */
  anonymize?: boolean
  /**
   * all groups when omitted
   *
   * @minItems 1
   */
  groups?: SupportBundleGroup[]
  /** applies to `pools`, `vms` and `xapiMessages` groups, all pools when omitted */
  pools?: string[]
  /** timestamp in milliseconds, only exports tasks started after it and RPU/RPR traces modified after it */
  tasksSince?: number
}
