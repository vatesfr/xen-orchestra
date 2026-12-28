export type VmBackupArchiveRestoreFilesFolder = { label: string; depth: number }

export type VmBackupArchiveRestoreFilesCrumb =
  | ({ type: 'folder'; isLast: boolean } & VmBackupArchiveRestoreFilesFolder)
  | { type: 'ellipsis'; items: VmBackupArchiveRestoreFilesFolder[] }
