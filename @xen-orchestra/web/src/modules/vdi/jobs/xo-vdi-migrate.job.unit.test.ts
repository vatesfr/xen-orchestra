import type { FrontXoPool } from '@/modules/pool/remote-resources/use-xo-pool-collection.ts'
import type { FrontXoSr } from '@/modules/storage-repository/remote-resources/use-xo-sr-collection.ts'
import { useXoVdiMigrateJob } from '@/modules/vdi/jobs/xo-vdi-migrate.job.ts'
import { createPrivilege } from '@/test/create-privilege.ts'
import { createSr } from '@/test/create-sr.ts'
import { createVdi } from '@/test/create-vdi.ts'
import { mockXoCollections, xoCollectionsMock } from '@/test/mock-xo-collections.ts'
import { currentUserMock } from '@/test/mock-xo-current-user.ts'
import { mockXoTaskUtils, taskUtilsMock } from '@/test/mock-xo-task-utils.ts'
import { mountComposable } from '@/test/mount-composable.ts'
import { ref } from 'vue'

// The task collection would open an SSE subscription
mockXoTaskUtils()

mockXoCollections('sr')

const POOL_ID = 'pool-1' as FrontXoPool['id']
const CURRENT_SR_ID = 'sr-current' as FrontXoSr['id']
const TARGET_SR_ID = 'sr-target' as FrontXoSr['id']

const currentSr = createSr({ id: CURRENT_SR_ID, $pool: POOL_ID })

const vdi = createVdi({ $SR: CURRENT_SR_ID, $pool: POOL_ID })

const migrateSendPrivilege = createPrivilege({ resource: 'vdi', action: 'migrate-send' })

const migrateReceivePrivilege = createPrivilege({ resource: 'sr', action: 'migrate-receive' })

function mountMigrateJob() {
  const { wrapper } = mountComposable(() => useXoVdiMigrateJob(() => [vdi], ref(undefined)))

  return wrapper.vm
}

beforeEach(() => {
  taskUtilsMock.reset()
  xoCollectionsMock.reset()
  xoCollectionsMock.srs.value = [currentSr, createSr({ id: TARGET_SR_ID, $pool: POOL_ID })]
})

describe('isRestricted', () => {
  it('is set for a user without the privilege to migrate the VDI', () => {
    currentUserMock.logInUser([migrateReceivePrivilege])

    const job = mountMigrateJob()

    expect(job.isRestricted).toBe(true)
    expect(job.canRun).toBe(false)
  })

  it('is set for a user allowed to receive a migration on the current SR of the VDI only', () => {
    currentUserMock.logInUser([
      migrateSendPrivilege,
      createPrivilege({ resource: 'sr', action: 'migrate-receive', selector: `id:${CURRENT_SR_ID}` }),
    ])

    const job = mountMigrateJob()

    expect(job.isRestricted).toBe(true)
    expect(job.canRun).toBe(false)
  })

  it('is not set for a user allowed to receive a migration on one of the other SRs', () => {
    currentUserMock.logInUser([
      migrateSendPrivilege,
      createPrivilege({ resource: 'sr', action: 'migrate-receive', selector: `id:${TARGET_SR_ID}` }),
    ])

    const job = mountMigrateJob()

    expect(job.isRestricted).toBe(false)
    expect(job.canRun).toBe(true)
  })

  it('is set for a user without any privilege to receive a migration while no SR is listed', () => {
    currentUserMock.logInUser([migrateSendPrivilege])
    xoCollectionsMock.srs.value = []

    const job = mountMigrateJob()

    expect(job.isRestricted).toBe(true)
    expect(job.canRun).toBe(false)
  })

  it('is not set without any other SR to migrate the VDI to', () => {
    currentUserMock.logInUser([migrateSendPrivilege, migrateReceivePrivilege])
    xoCollectionsMock.srs.value = [currentSr]

    const job = mountMigrateJob()

    expect(job.isRestricted).toBe(false)
    expect(job.canRun).toBe(true)
  })
})
