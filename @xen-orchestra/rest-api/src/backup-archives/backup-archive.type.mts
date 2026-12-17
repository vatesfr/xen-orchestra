export interface DeleteBackupArchivesBody {
  /**
   * IDs of the backup archives to delete.
   * @minItems 1
   */
  ids: string[]
  /**
   * Merge right away the disks of the deleted incremental VM archives that newer archives still use, to free
   * their space. Otherwise the next backup run of the VM merges them. Ignored for the other archives.
   * @default false
   */
  immediate?: boolean
}

export interface MountLiveDiskBody {
  /** One of the archive's `disks[].id`. */
  diskId: string
  /** Host to which the disk will be attached. */
  hostId: string
}

export interface HealthCheckBody {
  /** SR on which the archive is restored for the duration of the check. */
  srId: string
}
