export const poolMetadataBackupArchiveIds = [
  '/rest/v0/pool-metadata-backup-archives/231264c3-af43-4ec0-a3be-394c5b1fdbfc/xo-pool-metadata-backups/8db1c2da-2635-436f-8f78-62079fea3aa6/b7569d99-30f8-178a-7d94-801de3e29b5b/20250801T080832Z',
  '/rest/v0/pool-metadata-backup-archives/1af95910-01b4-4e87-9c2f-d895cafe0776/xo-pool-metadata-backups/8db1c2da-2635-436f-8f78-62079fea3aa6/b7569d99-30f8-178a-7d94-801de3e29b5b/20250918T132942Z',
]

export const partialPoolMetadataBackupArchives = [
  {
    id: '231264c3-af43-4ec0-a3be-394c5b1fdbfc/xo-pool-metadata-backups/8db1c2da-2635-436f-8f78-62079fea3aa6/b7569d99-30f8-178a-7d94-801de3e29b5b/20250801T080832Z',
    backupRepository: '231264c3-af43-4ec0-a3be-394c5b1fdbfc',
    timestamp: 1754035712000,
    href: '/rest/v0/pool-metadata-backup-archives/231264c3-af43-4ec0-a3be-394c5b1fdbfc/xo-pool-metadata-backups/8db1c2da-2635-436f-8f78-62079fea3aa6/b7569d99-30f8-178a-7d94-801de3e29b5b/20250801T080832Z',
  },
  {
    id: '1af95910-01b4-4e87-9c2f-d895cafe0776/xo-pool-metadata-backups/8db1c2da-2635-436f-8f78-62079fea3aa6/b7569d99-30f8-178a-7d94-801de3e29b5b/20250918T132942Z',
    backupRepository: '1af95910-01b4-4e87-9c2f-d895cafe0776',
    timestamp: 1758202182000,
    href: '/rest/v0/pool-metadata-backup-archives/1af95910-01b4-4e87-9c2f-d895cafe0776/xo-pool-metadata-backups/8db1c2da-2635-436f-8f78-62079fea3aa6/b7569d99-30f8-178a-7d94-801de3e29b5b/20250918T132942Z',
  },
]

export const poolMetadataBackupArchive = {
  type: 'xo-pool-metadata-backup',
  id: '1af95910-01b4-4e87-9c2f-d895cafe0776/xo-pool-metadata-backups/8db1c2da-2635-436f-8f78-62079fea3aa6/b7569d99-30f8-178a-7d94-801de3e29b5b/20250918T132942Z',
  backupRepository: '1af95910-01b4-4e87-9c2f-d895cafe0776',
  jobId: 'f2599aa4-7bb4-434b-bf71-cf0ebe1e06a4',
  jobName: 'Pool metadata backup',
  scheduleId: '8db1c2da-2635-436f-8f78-62079fea3aa6',
  scheduleName: 'daily',
  timestamp: 1758202182000,
  pool: {
    uuid: 'b7569d99-30f8-178a-7d94-801de3e29b5b',
    name_label: 'Lab pool',
    name_description: '',
  },
  poolMaster: {
    uuid: 'b61a5c92-700e-4966-a13b-00633f03eea8',
    name_label: 'lab-host-1',
    hostname: 'lab-host-1',
  },
}
