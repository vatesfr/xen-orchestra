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

export type RestoreVmDiskTarget =
  | {
      /** Copy the disk onto an SR. */
      type: 'restore'
      /** Destination SR, the `srId` of the restore when omitted. */
      srId?: string
    }
  | {
      /** Attach the backup disk itself to the restored VM, without copying it. Incremental backups only, restricted to administrators. */
      type: 'live-mount'
      /** Host to which the disk is attached. Every live mounted disk of a restore must use the same host. */
      hostId: string
      /** SR holding a local copy of the disk, which makes it writable. Read only when omitted. */
      cacheSrId?: string
    }
  | {
      /** Leave the disk out of the restored VM. */
      type: 'ignore'
    }

export interface RestoreVmBody {
  /** SR on which the VM is restored. */
  srId: string
  /**
   * Restore target of each disk, keyed by one of the archive's `disks[].uuid`. A disk without entry is copied onto `srId`.
   * Incremental backups only: every disk of a full backup is copied onto `srId`.
   */
  targetByDiskUuid?: Record<string, RestoreVmDiskTarget>
  /** Generate new MAC addresses for the VIFs of the restored VM. Incremental backups only: a full backup always gets new ones. */
  newMacAddresses?: boolean
  /** Incremental backups only: reuse the data of the disks still present on the pool and transfer only the differences. */
  useDifferentialRestore?: boolean
  /** Tag added to the restored VM. */
  additionalVmTag?: string
  /** Prefix added to the name of the restored VM. */
  vmNamePrefix?: string
}

/** The parameters of a restore which decide what it transfers: see `RestoreVmBody`. */
export interface EstimateRestoreSizeBody {
  /** SR on which the VM would be restored. */
  srId: string
  /**
   * Restore target of each disk, keyed by one of the archive's `disks[].uuid`. A disk without entry would be copied onto `srId`.
   * Incremental backups only: every disk of a full backup is copied onto `srId`.
   */
  targetByDiskUuid?: Record<string, RestoreVmDiskTarget>
  /** Incremental backups only: reuse the data of the disks still present on the pool and transfer only the differences. */
  useDifferentialRestore?: boolean
}

export interface HealthCheckBody {
  /** SR on which the archive is restored for the duration of the check. */
  srId: string
}
