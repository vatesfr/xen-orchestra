import {
  ArchiveCleanOptions,
  CheckResult,
  CleanResult,
  ResolvedBackupCleanOptions,
  VmBackupInterface,
  PartialBackupMetadata,
  DEFAULT_REMOVE_CONCURRENCY,
  MergedDisk,
} from './VmBackup.types.mjs'
import { RemoteHandlerAbstract } from '@xen-orchestra/fs'
import { basename, dirname, normalize, resolveFromFile } from '@xen-orchestra/fs/path'
import { RemoteDiskLineage } from './RemoteDiskLineage.mjs'
import { asyncEach } from '@vates/async-each'

/**
 * Deletes a delta VM backup's metadata json. Unused VHDs are detected and removed
 * separately by VmBackupDirectory's clean(). Shared with the legacy @xen-orchestra/backups
 * RemoteAdapter.
 */
export async function deleteDeltaVmBackups(
  handler: RemoteHandlerAbstract,
  backups: Array<{ metadataPath: string }>
): Promise<void> {
  await asyncEach(backups, ({ metadataPath }) => handler.unlink(metadataPath), {
    concurrency: DEFAULT_REMOVE_CONCURRENCY,
    stopOnError: false,
  })
}

export class VmIncrementalBackupArchive implements VmBackupInterface {
  handler: RemoteHandlerAbstract
  metadataPath: string
  metadata: PartialBackupMetadata
  readonly diskPaths: Array<string>
  rootPath: string
  opts: ResolvedBackupCleanOptions
  diskLineages: Map<string, RemoteDiskLineage> = new Map()

  #isChecked = false
  #isComplete = false

  get isChecked(): boolean {
    return this.#isChecked
  }

  get isComplete(): boolean {
    return this.#isComplete
  }

  constructor(
    handler: RemoteHandlerAbstract,
    rootPath: string, // xo-vm-backups/<vmUuid>/
    metadataPath: string, // xo-vm-backups/<vmUuid>/<timestamp>_<scheduleId>.json
    metadata: PartialBackupMetadata,
    diskPaths: Array<string>, // xo-vm-backups/<vmUuid>/vdis/<jobId>/<vdiUuid>/<snapshotUuid>.alias.vhd (one per VDI)
    opts: ResolvedBackupCleanOptions,
    lineageRegistry?: Map<string, RemoteDiskLineage>
  ) {
    this.handler = handler
    this.rootPath = normalize(rootPath)
    this.metadataPath = normalize(metadataPath)
    this.metadata = metadata
    this.diskPaths = diskPaths.map(path => normalize(path))
    this.opts = opts
    if (lineageRegistry !== undefined) {
      this.diskLineages = lineageRegistry
    }
  }

  async init(): Promise<void> {
    // Build one RemoteDiskLineage per VDI directory derived from diskPaths
    for (const diskPath of this.diskPaths) {
      const vdiDir = dirname(diskPath)
      if (!this.diskLineages.has(vdiDir)) {
        const lineage = new RemoteDiskLineage(this.handler, vdiDir, this.opts)
        this.diskLineages.set(vdiDir, lineage)
        try {
          await lineage.init()
        } catch (error) {
          if (error?.code === 'NOT_SUPPORTED') throw error
          this.opts.logWarn('failed to scan VDI directory', { vdiDir, error })
        }
      }
    }
  }

  async check(): Promise<CheckResult> {
    const missingDisks: string[] = []
    const brokenDisks: string[] = []

    if (this.diskPaths.length === 0) {
      this.opts.logWarn('incremental backup has no disk paths', { metadataPath: this.metadataPath })
      this.#isComplete = false
    } else {
      for (const diskPath of this.diskPaths) {
        const lineage = this.diskLineages.get(dirname(diskPath))
        if (lineage === undefined || !lineage.isPathAccessible(diskPath)) {
          if (lineage?.isBroken(diskPath)) {
            this.opts.logWarn('disk check error', { path: diskPath })
            brokenDisks.push(diskPath)
          } else {
            this.opts.logWarn('disk file missing', { path: diskPath })
            missingDisks.push(diskPath)
          }
        }
      }

      this.#isComplete = missingDisks.length === 0 && brokenDisks.length === 0
      if (!this.#isComplete) {
        this.opts.logWarn('incremental backup is incomplete', {
          metadataPath: this.metadataPath,
          missingDisks,
          brokenDisks,
        })
      }
    }
    if (this.#isComplete) {
      for (const diskPath of this.diskPaths) {
        this.diskLineages.get(dirname(diskPath))?.addActiveDiskPath(diskPath)
      }
    }

    this.#isChecked = true
    return { isValid: this.#isComplete, missingDisks, brokenDisks }
  }

  /**
   * Removes the metadata file if the backup is incomplete (missing disks).
   * If mergedDisks is provided, records the size on disk of this archive's merged disks
   * in vhdsSizeOnDisk (removed when unknown) and records whether they are still differencing.
   * When the size on disk of a merged disk is unknown (chains started before it was recorded),
   * size is set to the stream size of the merged disks, which the backup usage falls back to.
   * Actual disk merge/deletion is handled by RemoteDiskLineage.
   */
  async clean({
    remove = this.opts.remove ?? false,
    mergedDisks,
    hasMergeLeft,
  }: ArchiveCleanOptions = {}): Promise<CleanResult> {
    if (!this.#isChecked) {
      await this.check()
    }

    const removedFiles: string[] = []
    if (!this.#isComplete) {
      removedFiles.push(this.metadataPath)
    }

    if (remove) {
      for (const file of removedFiles) {
        try {
          await this.handler.unlink(file)
        } catch (error) {
          this.opts.logWarn(`Issue removing ${file}`, { error })
        }
      }
    }

    const changedFiles: string[] = []
    const updates: Record<string, MergedDisk> = {}
    // wait until none of the disks has a merge left: the next clean updates the metadata then
    if (mergedDisks !== undefined && !this.diskPaths.some(diskPath => hasMergeLeft?.(diskPath))) {
      for (const [vdiRef, relPath] of Object.entries(this.metadata.vhds ?? {})) {
        const vhdPath = normalize(resolveFromFile(this.metadataPath, relPath))
        const mergedDisk = mergedDisks.get(vhdPath)
        if (mergedDisk !== undefined) {
          updates[vdiRef] = mergedDisk
        }
      }

      if (Object.keys(updates).length > 0) {
        await this.updateMetadata(updates)
        changedFiles.push(this.metadataPath)
      }
    }

    return { removedFiles, changedFiles }
  }

  /**
   * Updates the size on disk and the differencing status of the merged disks, then writes the metadata file.
   * If the size on disk of a merged disk is unknown, size is set to the stream size of the merged disks.
   */
  async updateMetadata(updates: Record<string, MergedDisk>): Promise<void> {
    const vhdsSizeOnDisk = { ...this.metadata.vhdsSizeOnDisk }
    const totalStreamSize = Object.values(updates).reduce((total, { streamSize }) => {
      return total + streamSize
    }, 0)

    for (const [vdiRef, { sizeOnDisk }] of Object.entries(updates)) {
      if (sizeOnDisk === undefined) {
        // Chains started before sizeOnDisk existed have no size on disk: size keeps the merged disks' stream size,
        // which the backup usage falls back to
        this.metadata.size = totalStreamSize
        delete vhdsSizeOnDisk[vdiRef]
      } else {
        vhdsSizeOnDisk[vdiRef] = sizeOnDisk
      }
    }
    this.metadata.vhdsSizeOnDisk = vhdsSizeOnDisk
    this.metadata.isVhdDifferencing = this.metadata.isVhdDifferencing ?? {}
    for (const [vdiRef, { isDifferencing }] of Object.entries(updates)) {
      this.metadata.isVhdDifferencing[vdiRef] = isDifferencing
    }
    await this.handler.writeFile(this.metadataPath, JSON.stringify(this.metadata), { flags: 'w' })
  }

  /**
   * Returns the metadata file path and active disk paths if the backup is complete, empty otherwise.
   * Must be called after check().
   */
  getAssociatedFiles({ prefix = false }): Array<string> {
    if (!this.#isComplete) {
      return []
    }
    const files = [this.metadataPath, ...this.diskPaths]
    return prefix ? files : files.map(file => basename(file))
  }
}
