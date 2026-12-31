import { useXoServerForgetJob } from '@/modules/server/jobs/xo-server-forget.job.ts'
import type { FrontXoServer } from '@/modules/server/remote-resources/use-xo-server-collection.ts'
import { createPrivilege } from '@/test/create-privilege.ts'
import { createServer } from '@/test/create-server.ts'
import { currentUserMock } from '@/test/mock-xo-current-user.ts'
import { mockXoServerCollection, serverCollectionMock } from '@/test/mock-xo-server-collection.ts'
import { mountComposable } from '@/test/mount-composable.ts'
import { ref } from 'vue'

mockXoServerCollection()

const SERVER = createServer()

function mountJob(servers: FrontXoServer[] = [SERVER]) {
  serverCollectionMock.servers.value = servers

  return mountComposable(() => useXoServerForgetJob([ref(SERVER.id)])).wrapper.vm
}

beforeEach(() => {
  serverCollectionMock.reset()
})

describe('isRestricted', () => {
  it('is set for a user without the privilege to forget the server', () => {
    currentUserMock.setAdmin(false)

    const job = mountJob()

    expect(job.isRestricted).toBe(true)
    expect(job.canRun).toBe(false)
  })

  it('is not set for a user with the privilege to forget the server', () => {
    currentUserMock.setAdmin(false)
    currentUserMock.privileges.value = [
      createPrivilege({ resource: 'server', action: 'delete', selector: `id:${SERVER.id}` }),
    ]

    const job = mountJob()

    expect(job.isRestricted).toBe(false)
    expect(job.canRun).toBe(true)
  })

  it('is set when the privilege to forget servers is narrowed to another label', () => {
    currentUserMock.setAdmin(false)
    currentUserMock.privileges.value = [
      createPrivilege({ resource: 'server', action: 'delete', selector: 'label:Prod' }),
    ]

    const job = mountJob()

    expect(job.isRestricted).toBe(true)
    expect(job.canRun).toBe(false)
  })

  it('is not set for a server the collection does not hold yet', () => {
    currentUserMock.setAdmin(false)

    const job = mountJob([])

    expect(job.isRestricted).toBe(false)
    expect(job.canRun).toBe(true)
  })
})
