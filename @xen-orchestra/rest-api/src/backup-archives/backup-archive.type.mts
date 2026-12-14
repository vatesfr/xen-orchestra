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
