import { RemoteHandlerAbstract } from '@xen-orchestra/fs'
import { basename, normalize } from '@xen-orchestra/fs/path'
import { resolve } from 'node:path'
import { VmFullBackupArchive } from './VmFullBackupArchive.mjs'
import { VmIncrementalBackupArchive } from './VmIncrementalBackupArchive.mjs'
import { RemoteDiskLineage } from './RemoteDiskLineage.mjs'
import {
  ArchiveCleanOptions,
  BackupCleanOptions,
  CheckResult,
  CleanResult,
  VmBackupInterface,
  PartialBackupMetadata,
  ResolvedBackupCleanOptions,
  DEFAULT_MERGE_CONCURRENCY,
  MergedDisk,
} from './VmBackup.types.mjs'
import { cleanOrphanDiskDirs } from '@xen-orchestra/backup-archive/disks'
import { asyncEach } from '@vates/async-each'
import { createLogger } from '@xen-orchestra/log'
import { readBackupCache, writeBackupCache } from './BackupCache.mjs'
import { unlinkTolerant } from './_unlinkTolerant.mjs'

const { info: logInfo, warn: logWarn } = createLogger('xo:backup-archive')

const FILES_TO_KEEP = ['cache.json.gz', 'vdis']

export class VmBackupDirectory implements VmBackupInterface {
  handler: RemoteHandlerAbstract
  rootPath: string
  files: Array<string> = []
  orphans: Set<string> = new Set()
  backupArchives: Map<string, VmBackupInterface> = new Map()
  opts: ResolvedBackupCleanOptions

  // Cached result of the last check() call; invalidated by init()
  #checkResult: (CheckResult & { orphans: string[]; linked: string[] }) | undefined = undefined
  #uniqueLineages: Map<string, RemoteDiskLineage> | undefined = undefined

  // Set by #checkCacheCount(): the on-disk cache did not match the archives found
  // on disk, so clean() must regenerate it even when nothing was merged/removed.
  #cacheOutOfSync = false

  // Set by #checkCacheCount(): whether cache.json.gz existed at the start of the run.
  #cacheExisted = false

  // Set by init(): a metadata file could not be loaded, so the disks and VDI directories it references
  // are unknown: during this run, no disk is merged or deleted and no VDI directory or root-level file (other than
  // metadata) is deleted as orphan.
  #scanIncomplete = false

  // Set by init(): metadata files that could not be read (e.g. transient storage error). They may be
  // valid, so they are kept instead of being removed as orphan.
  #unreadableMetadata: Set<string> = new Set()

  constructor(
    handler: RemoteHandlerAbstract,
    vmBackupPath: string,
    opts: BackupCleanOptions = {
      fix: true,
      merge: false,
      remove: false,
      logInfo,
      logWarn,
    }
  ) {
    this.handler = handler
    this.rootPath = vmBackupPath
    this.opts = {
      ...opts,
      fix: opts.fix ?? true,
      merge: opts.merge ?? false,
      remove: opts.remove ?? false,
      logInfo: opts.logInfo ?? logInfo,
      logWarn: opts.logWarn ?? logWarn,
    }
  }

  async #readCache(path: string): Promise<Record<string, unknown> | undefined> {
    return readBackupCache(this.handler, path, logWarn)
  }

  async #writeCache(path: string, data: Record<string, unknown>): Promise<void> {
    return writeBackupCache(this.handler, path, data, logWarn)
  }

  async init() {
    this.files = (await this.handler.list(this.rootPath, { prependDir: true })).map(file => normalize(file))
    this.#checkResult = undefined
    this.#uniqueLineages = new Map()
    this.#scanIncomplete = false
    this.#unreadableMetadata = new Set()

    for (const fullPath of this.files.filter(path => path.endsWith('.json'))) {
      // outside of the `try` below: an archive that fails to load is ignored, and its metadata would then be
      // removed as an orphan
      this.opts.signal?.throwIfAborted()

      let metadata: PartialBackupMetadata | undefined
      let isRead = false
      try {
        const content = await this.handler.readFile(fullPath)
        isRead = true
        metadata = JSON.parse(content.toString()) satisfies PartialBackupMetadata
      } catch (error) {
        this.#scanIncomplete = true
        if (!isRead) {
          this.#unreadableMetadata.add(fullPath)
        }
        this.opts.logWarn(`Issue ${isRead ? 'parsing' : 'reading'} ${basename(fullPath)}`, { path: fullPath, error })
      }
      if (metadata !== undefined) {
        try {
          const backupArchive = await this.instantiateBackupArchive(fullPath, metadata)
          this.backupArchives.set(fullPath, backupArchive)
        } catch (error) {
          if (error?.code === 'NOT_SUPPORTED') throw error
          this.#scanIncomplete = true
          this.opts.logWarn(`Issue loading ${metadata.xva ?? metadata.vhds}`, { json: fullPath, backup: metadata })
        }
      }
    }
  }

  getAssociatedFiles({ prefix = false }) {
    const files = this.files.filter(file => FILES_TO_KEEP.some(pattern => file.endsWith(pattern)))
    return prefix ? files : files.map(file => basename(file))
  }

  async check(): Promise<CheckResult & { orphans: string[]; linked: string[] }> {
    await this.#checkCacheCount()

    for (const backupArchive of this.backupArchives.values()) {
      this.opts.signal?.throwIfAborted()
      await backupArchive.check()
    }

    // allUsedFiles is used for root-level orphan detection only.
    // Active disk paths are accumulated per-lineage by each archive during check() above.
    const allUsedFiles = new Set<string>([
      ...Array.from(this.backupArchives.values()).flatMap(archive => archive.getAssociatedFiles({ prefix: true })),
      ...this.getAssociatedFiles({ prefix: true }),
      ...this.#unreadableMetadata,
    ])

    for (const lineage of this.#uniqueLineages!.values()) {
      await lineage.check()
    }

    const orphans = this.files.filter(file => !allUsedFiles.has(file))
    const linked = Array.from(allUsedFiles)
    this.#checkResult = { isValid: orphans.length === 0, orphans, linked }
    return this.#checkResult
  }

  async clean({
    remove = this.opts.remove ?? false,
    merge = this.opts.merge ?? false,
  }: ArchiveCleanOptions = {}): Promise<CleanResult> {
    const { signal } = this.opts
    signal?.throwIfAborted()

    // Use cached check result if available, otherwise run check now
    const { orphans } = this.#checkResult ?? (await this.check())

    let cacheNeedsRegen = false
    let someLineageMergedOrShouldBe = false

    // Merge/delete orphan disks in VDI directories covered by archives; collect merged sizes per disk path.
    // When a metadata file could not be loaded, the disks it references look orphan: none is merged or deleted
    // during this run.
    if ((remove || merge) && this.#scanIncomplete) {
      this.opts.logWarn('some backup metadata could not be loaded, unused disks will not be merged nor deleted', {
        path: this.rootPath,
      })
    }
    const lineageCleanOpts = this.#scanIncomplete ? { remove: false, merge: false } : { remove, merge }
    const allMergedDisks = new Map<string, MergedDisk>()
    await asyncEach(
      Array.from(this.#uniqueLineages!.entries()),
      async ([_vdiDir, lineage]) => {
        const { mergedDisks, removedFiles, merge: hasPendingMerge } = await lineage.clean(lineageCleanOpts)
        if (removedFiles.length > 0) {
          cacheNeedsRegen = true
        }
        if (hasPendingMerge) {
          someLineageMergedOrShouldBe = true
        }
        for (const [diskPath, mergedDisk] of mergedDisks || []) {
          allMergedDisks.set(diskPath, mergedDisk)
        }
      },
      { concurrency: DEFAULT_MERGE_CONCURRENCY }
    )

    // Delete VDI directories not referenced by any archive, unless a metadata file could not be
    // loaded: the VDI directories it references would wrongly look orphan
    if (!signal?.aborted) {
      if (remove && this.#scanIncomplete) {
        this.opts.logWarn('some backup metadata could not be loaded, orphan VDI directories will not be deleted', {
          path: this.rootPath,
        })
      }
      const coveredDirs = new Set(this.#uniqueLineages!.keys())
      await cleanOrphanDiskDirs(this.handler, this.rootPath, coveredDirs, {
        remove: remove && !this.#scanIncomplete,
        logWarn: this.opts.logWarn,
        logInfo: this.opts.logInfo,
      })
    }

    // The lineages resolve once stopped: the clean rejects here, unless a merge has completed. Such a merge has removed
    // its state, so the next clean would not update the metadata of its backups. What follows is not stopped: the
    // archive cleans remove metadata files and rewrite others, which the cache below and the journal written by the
    // caller once the clean resolves must both record.
    if (signal?.aborted && allMergedDisks.size === 0) {
      throw signal.reason
    }

    // Let each archive clean its own files (e.g. remove metadata for incomplete backups)
    // and update metadata with merged sizes if applicable
    const archiveRemovedFiles = new Set<string>()
    const changedFiles = new Set<string>()
    const goneArchives: string[] = []
    await asyncEach(
      Array.from(this.backupArchives.entries()),
      async ([metadataPath, archive]: [string, VmBackupInterface]) => {
        const { removedFiles, changedFiles: archiveChangedFiles } = await archive.clean({
          remove,
          mergedDisks: allMergedDisks,
        })
        if (removedFiles.length > 0) {
          cacheNeedsRegen = true
          removedFiles.forEach(file => archiveRemovedFiles.add(file))
        }
        if (removedFiles.includes(metadataPath)) {
          goneArchives.push(metadataPath)
        }
        archiveChangedFiles?.forEach(file => changedFiles.add(file))
      },
      { concurrency: 2 }
    )

    // an archive whose metadata has just been deleted is not a backup anymore: it must not be
    // advertised by the regenerated cache
    for (const metadataPath of goneArchives) {
      this.backupArchives.delete(metadataPath)
    }

    if (this.#cacheExisted && (allMergedDisks.size > 0 || cacheNeedsRegen || this.#cacheOutOfSync)) {
      await this.#regenerateCache()
    }

    // Delete root-level orphan files (stray xva, checksum, json, etc.), skip folders.
    // When a metadata file could not be loaded, the files it references (e.g. the xva of a full backup) look
    // orphan: only the orphan metadata files (invalid ones, unreadable ones being kept) are deleted during this run.
    const removableOrphans = this.#scanIncomplete ? orphans.filter(orphan => orphan.endsWith('.json')) : orphans
    if (remove && removableOrphans.length < orphans.length) {
      this.opts.logWarn('some backup metadata could not be loaded, orphan files will not be deleted', {
        path: this.rootPath,
      })
    }
    if (remove) {
      await asyncEach(
        removableOrphans,
        async (orphan: string) => {
          try {
            await this.handler.unlink(orphan)
          } catch (error) {
            if (error?.code === 'EISDIR') {
              this.opts.logWarn('orphan is a directory, skipping deletion', { path: orphan })
            } else if (error?.code !== 'ENOENT') {
              throw error
            }
          }
        },
        { concurrency: 2 }
      )
    }

    const sizeOnDisks = [...allMergedDisks.values()].map(({ sizeOnDisk }) => sizeOnDisk)
    const size = sizeOnDisks.reduce<number | undefined>(
      (total, merged) => (total !== undefined && merged !== undefined ? total + merged : undefined),
      0
    )
    // `removedFiles` lists the files this run removed, or would have removed if `remove` were set:
    // root-level orphans plus the files each archive deemed removable (e.g. the metadata of an
    // incomplete backup). Callers acting on it must therefore check `remove` themselves.
    removableOrphans.forEach(orphan => archiveRemovedFiles.add(orphan))
    return {
      removedFiles: Array.from(archiveRemovedFiles),
      changedFiles: Array.from(changedFiles),
      merge: someLineageMergedOrShouldBe,
      size: size,
    }
  }

  async #checkCacheCount(): Promise<void> {
    const cachePath = `${this.rootPath}/cache.json.gz`

    this.#cacheExisted = false
    this.#cacheOutOfSync = false

    if (!this.files.includes(normalize(cachePath))) {
      return
    }

    if (this.handler.isImmutable()) {
      // RemoteAdapter never creates cache.json.gz on immutable repositories: remove the
      // leftover, readable or not, and never regenerate it. Best effort: some remotes
      // (e.g. S3) may not normalize a permission error to EPERM, so tolerate any error.
      try {
        await this.handler.unlink(cachePath)
      } catch (error) {
        this.opts.logWarn('error while deleting leftover backup cache', { path: cachePath, error })
      }
      return
    }

    const existingCache = await this.#readCache(cachePath)
    if (existingCache === undefined) {
      // present but unreadable: drop it, RemoteAdapter will recreate a valid one
      this.opts.logWarn('removing unreadable backup cache', { path: cachePath })
      await unlinkTolerant(this.handler, cachePath)
      return
    }

    this.#cacheExisted = true
    const actual = Object.keys(existingCache).length
    const expected = this.backupArchives.size
    this.#cacheOutOfSync = actual !== expected
    if (this.#cacheOutOfSync) {
      this.opts.logWarn('unexpected number of entries in backup cache', { path: cachePath, actual, expected })
    }
  }

  async #regenerateCache(): Promise<void> {
    const cachePath = `${this.rootPath}/cache.json.gz`
    const cache: Record<string, object> = {}
    for (const [path, archive] of this.backupArchives.entries()) {
      const a = archive as VmFullBackupArchive | VmIncrementalBackupArchive
      cache[path] = { _filename: path, id: path, ...a.metadata }
    }
    await this.#writeCache(cachePath, cache)
  }

  async instantiateBackupArchive(metadataPath: string, metadata: PartialBackupMetadata) {
    let backupArchive: VmBackupInterface
    try {
      if (metadata.mode === 'full') {
        backupArchive = new VmFullBackupArchive(
          this.handler,
          this.rootPath,
          metadataPath,
          metadata,
          resolve('/', this.rootPath, metadata.xva!),
          this.opts
        )
      } else if (metadata.mode === 'delta') {
        const rawDiskPaths = metadata.vhds
        const diskPaths =
          rawDiskPaths !== undefined ? Object.values(rawDiskPaths).map(p => resolve('/', this.rootPath, p)) : []
        backupArchive = new VmIncrementalBackupArchive(
          this.handler,
          this.rootPath,
          metadataPath,
          metadata,
          diskPaths,
          this.opts,
          this.#uniqueLineages
        )
      } else {
        throw new Error(`Mode ${metadata.mode} not supported`)
      }
    } catch (error) {
      this.opts.logWarn(`Error trying to create backupArchive from ${metadataPath}`, { metadata })
      throw new Error(`Error trying to create backupArchive from ${metadataPath}`, { cause: error })
    }
    await backupArchive.init()
    return backupArchive
  }

  /**
   * Creates a fresh instance with the given handler/path/opts, then runs init/check/clean.
   * The `lock` option is accepted but ignored (locking is the caller's responsibility).
   */
  static async cleanVm(
    handler: RemoteHandlerAbstract,
    vmBackupPath: string,
    opts: BackupCleanOptions & { lock?: boolean } = {}
  ) {
    const { lock: _lock, ...cleanOpts } = opts
    const dir = new VmBackupDirectory(handler, vmBackupPath, cleanOpts)
    await dir.init()
    await dir.check()
    return await dir.clean({ remove: cleanOpts.remove, merge: cleanOpts.merge })
  }
}
