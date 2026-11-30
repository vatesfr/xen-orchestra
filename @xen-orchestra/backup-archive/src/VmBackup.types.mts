import { RemoteHandlerAbstract } from '@xen-orchestra/fs'

export interface PartialBackupMetadata {
  mode: 'full' | 'delta'
  xva?: string
  vhds?: Record<string, string>
  vdis?: Record<string, unknown>
  isVhdDifferencing?: Record<string, boolean>
  // Transferred size. A merge only rewrites it, with the merged disks' stream size, when their size on disk is unknown.
  size?: number
  // Space used by each disk, keyed by vdiRef, updated by merges
  vhdsSizeOnDisk?: Record<string, number>
  // Space used by the XVA of a full backup, .checksum included
  sizeOnDisk?: number
  jobId: string
  scheduleId: string
  timestamp: number
  // 'true' when written by code including the non-NBD qcow2 corruption fix and its force-full
  // gate; its absence marks a potentially-corrupt older backup and makes the gate re-probe.
  // Preserved (never stamped) across merges here.
  // @todo remove this code and the logic associated on 2027 01 01
  includeNonNbdQcow2Fix?: boolean
}
export const DEFAULT_MERGE_CONCURRENCY = 1
export const DEFAULT_REMOVE_CONCURRENCY = 4

export interface BackupCleanOptions {
  fix?: boolean
  merge?: boolean
  remove?: boolean
  mergeBlockConcurrency?: number
  mergeConcurrency?: number
  // stops the clean between two operations, and the merges between two blocks; the clean of the VM backup directory
  // then rejects with the reason of the signal (a disk lineage resolves with its `mergesLeft`, the directory decides).
  // A merge keeps its state and is resumed by the next clean. Once a merge has completed, the clean resolves instead:
  // the other merges are still stopped, but the metadata of the backups is updated. Once the clean has started to
  // update the metadata files of the backups, it is not stopped anymore.
  signal?: AbortSignal
  onProgress?: (progress: { total: number; done: number }) => void
  logInfo?: (message: any, opts?: object) => void
  logWarn?: (message: any, opts?: object) => void
}

export type ResolvedBackupCleanOptions = BackupCleanOptions & {
  logInfo: (message: any, opts?: object) => void
  logWarn: (message: any, opts?: object) => void
}

export interface ArchiveCleanOptions {
  remove?: boolean
  merge?: boolean
  mergedDisks?: Map<string, MergedDisk>
  // whether a disk may still have a merge to do, after a stopped clean
  hasMergeLeft?: (diskPath: string) => boolean
}

export interface CheckResult {
  isValid: boolean
  // Files referenced by metadata but absent on disk
  missingDisks?: string[]
  // Disk files that exist but failed to open (corrupted)
  brokenDisks?: string[]
  // Files present on disk but not referenced by metadata
  orphans?: string[]
  // Files referenced by at least one valid backup
  linked?: string[]
}

export type CleanResult = {
  removedFiles: string[]
  // Files rewritten in place (e.g. metadata recording the size on disk of the disks a merge rewrote)
  changedFiles?: string[]
  merge?: boolean
  size?: number
  mergedDisks?: Map<string, MergedDisk>
  // merge targets a lineage stopped by the signal has not merged: their merge was stopped, or not started
  mergesLeft?: string[]
}

export interface VmBackupInterface {
  handler: RemoteHandlerAbstract
  // metadataPath: string
  // metadata: PartialBackupMetadata
  rootPath: string
  opts: BackupCleanOptions

  init(): Promise<void>
  check(): Promise<CheckResult>
  clean(opts?: ArchiveCleanOptions): Promise<CleanResult>
  getAssociatedFiles(opts: object): Array<string>
}

export type MergedDisk = {
  sizeOnDisk: number | undefined
  streamSize: number
  isDifferencing: boolean
}
