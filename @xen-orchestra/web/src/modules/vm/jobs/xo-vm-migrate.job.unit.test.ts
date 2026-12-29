import type { FrontXoHost } from '@/modules/host/remote-resources/use-xo-host-collection.ts'
import type { FrontXoPool } from '@/modules/pool/remote-resources/use-xo-pool-collection.ts'
import type { FrontXoSr } from '@/modules/storage-repository/remote-resources/use-xo-sr-collection.ts'
import type { FrontXoVdi } from '@/modules/vdi/remote-resources/use-xo-vdi-collection.ts'
import type { VmMigratePayload } from '@/modules/vm/form/migrate/use-vm-migrate-form.ts'
import { useXoVmMigrateJob } from '@/modules/vm/jobs/xo-vm-migrate.job.ts'
import type { FrontXoVm } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import { ApiError } from '@/shared/error/api.error.ts'
import { fetchPost } from '@/shared/utils/fetch.util.ts'
import { createHost } from '@/test/create-host.ts'
import { createPrivilege } from '@/test/create-privilege.ts'
import { createVm } from '@/test/create-vm.ts'
import { t } from '@/test/i18n.ts'
import { itCanRun, itCannotRun, itRejectsWithRequestError } from '@/test/job-cases.ts'
import { mockOverlay, overlayMock } from '@/test/mock-overlay.ts'
import { xoCollectionsMock, mockXoCollections } from '@/test/mock-xo-collections.ts'
import { currentUserMock } from '@/test/mock-xo-current-user.ts'
import { answerPostsWithTask, taskUtilsMock, mockXoTaskUtils } from '@/test/mock-xo-task-utils.ts'
import { mountComposable } from '@/test/mount-composable.ts'
import { mockedExport } from '@/test/spy-on-module.ts'
import { VM_OPERATIONS, VM_POWER_STATE } from '@vates/types'
import { flushPromises } from '@vue/test-utils'
import { ref } from 'vue'

const fetchPostMock = mockedExport(fetchPost)

const { monitorTask: monitorTaskMock } = taskUtilsMock

// The task collection would open an SSE subscription
mockXoTaskUtils()
mockOverlay()

const POOL_ID = 'pool-source' as FrontXoPool['id']
const OTHER_POOL_ID = 'pool-other' as FrontXoPool['id']
const HOST_ID = 'host-target' as FrontXoHost['id']
const OTHER_POOL_HOST_ID = 'host-other-pool' as FrontXoHost['id']

const hosts = [
  createHost({ id: HOST_ID, $pool: POOL_ID }),
  createHost({ id: OTHER_POOL_HOST_ID, $pool: OTHER_POOL_ID }),
]

mockXoCollections('host')

const payload: VmMigratePayload = { hostId: HOST_ID }

const payloadWithMovedDisk: VmMigratePayload = {
  hostId: HOST_ID,
  srIdByVdiId: { ['vdi-1' as FrontXoVdi['id']]: 'sr-1' as FrontXoSr['id'] },
}

const crossPoolPayload: VmMigratePayload = { hostId: OTHER_POOL_HOST_ID }

const unknownHostPayload: VmMigratePayload = { hostId: 'host-unknown' as FrontXoHost['id'] }

const migrateSendPrivilege = createPrivilege({ resource: 'vm', action: 'migrate-send' })

const migrateReceivePrivilege = createPrivilege({ resource: 'host', action: 'migrate-receive' })

// An explicit `undefined` must reach the job, so the payload is passed through an object rather than
// a parameter with a default value, which `undefined` would trigger
function mountMigrateJob(
  vm: FrontXoVm,
  { payload: migratePayload }: { payload: VmMigratePayload | undefined } = { payload }
) {
  const { wrapper } = mountComposable(() => useXoVmMigrateJob(() => vm, ref(migratePayload)))

  return wrapper.vm
}

beforeEach(() => {
  taskUtilsMock.reset()
  overlayMock.reset()
  xoCollectionsMock.reset()
  xoCollectionsMock.hosts.value = hosts

  answerPostsWithTask(fetchPostMock)
})

describe('validate', () => {
  itCanRun([
    {
      name: 'can run for a running VM',
      mountJob: () => mountMigrateJob(createVm({ power_state: VM_POWER_STATE.RUNNING })),
    },
    {
      name: 'can run for a halted VM before the drawer has produced a payload',
      mountJob: () => mountMigrateJob(createVm({ power_state: VM_POWER_STATE.HALTED }), { payload: undefined }),
    },
    {
      name: 'can run for a halted VM migrated to another pool',
      mountJob: () =>
        mountMigrateJob(createVm({ power_state: VM_POWER_STATE.HALTED, $pool: POOL_ID }), {
          payload: crossPoolPayload,
        }),
    },
    {
      name: 'can run for a halted VM migrated within its pool when a disk changes SR',
      mountJob: () =>
        mountMigrateJob(createVm({ power_state: VM_POWER_STATE.HALTED, $pool: POOL_ID }), {
          payload: payloadWithMovedDisk,
        }),
    },
    {
      name: 'can run for a halted VM migrated within its pool without any disk changing SR',
      mountJob: () => mountMigrateJob(createVm({ power_state: VM_POWER_STATE.HALTED, $pool: POOL_ID })),
    },
    {
      name: 'can run for a suspended VM migrated to another pool',
      mountJob: () =>
        mountMigrateJob(createVm({ power_state: VM_POWER_STATE.SUSPENDED, $pool: POOL_ID }), {
          payload: crossPoolPayload,
        }),
    },
    {
      name: 'can run for a suspended VM migrated within its pool when a disk changes SR',
      mountJob: () =>
        mountMigrateJob(createVm({ power_state: VM_POWER_STATE.SUSPENDED, $pool: POOL_ID }), {
          payload: payloadWithMovedDisk,
        }),
    },
    {
      name: 'can run for a suspended VM migrated within its pool without any disk changing SR',
      mountJob: () => mountMigrateJob(createVm({ power_state: VM_POWER_STATE.SUSPENDED, $pool: POOL_ID })),
    },
    {
      name: 'can run for a running VM migrated within its pool without any disk changing SR',
      mountJob: () => mountMigrateJob(createVm({ power_state: VM_POWER_STATE.RUNNING, $pool: POOL_ID })),
    },
    {
      name: 'can run before the drawer has produced a payload',
      mountJob: () => mountMigrateJob(createVm(), { payload: undefined }),
    },
  ])

  itCannotRun([
    {
      name: 'cannot run for a paused VM',
      mountJob: () => mountMigrateJob(createVm({ power_state: VM_POWER_STATE.PAUSED })),
      errorMessage: t('job:vm-migrate:paused'),
    },
    {
      name: 'cannot run when migrate_send is blocked on the VM',
      mountJob: () =>
        mountMigrateJob(createVm({ blockedOperations: { migrate_send: 'true' } as FrontXoVm['blockedOperations'] })),
      errorMessage: t('job:vm-migrate:blocked-operation'),
    },
    {
      name: 'cannot run when pool_migrate is blocked on the VM',
      mountJob: () =>
        mountMigrateJob(createVm({ blockedOperations: { pool_migrate: 'true' } as FrontXoVm['blockedOperations'] })),
      errorMessage: t('job:vm-migrate:blocked-operation'),
    },
    {
      name: 'cannot run when the destination host is not in the collection',
      mountJob: () =>
        mountMigrateJob(createVm({ power_state: VM_POWER_STATE.HALTED, $pool: POOL_ID }), {
          payload: unknownHostPayload,
        }),
      errorMessage: t('job:vm-migrate:missing-host'),
    },
  ])

  it('reports a migration in progress while the VM is being migrated', () => {
    const job = mountMigrateJob(createVm({ current_operations: { 'op-1': VM_OPERATIONS.MIGRATE_SEND } }))

    expect(job.canRun).toBe(false)
    expect(job.isRunning).toBe(true)
    expect(job.errorMessage).toBe(t('job:vm-migrate:in-progress'))
  })

  // Reopening the menu mounts a new job instance whose payload is still empty: it must see the migration in progress
  it('reports a migration in progress to another instance without payload', async () => {
    monitorTaskMock.mockReturnValue(new Promise(() => {}))

    const vm = createVm()

    // Both instances are mounted together so they share the same job store
    const { wrapper } = mountComposable(() => {
      const { run } = useXoVmMigrateJob(() => vm, ref(payload))
      const { isRunning, canRun } = useXoVmMigrateJob(() => vm, ref(undefined))

      return { run, isRunning, canRun }
    })

    void wrapper.vm.run()
    await flushPromises()

    expect(wrapper.vm.isRunning).toBe(true)
    expect(wrapper.vm.canRun).toBe(false)
  })
})

describe('isRestricted', () => {
  it('is set for a user without the privilege to migrate the VM', () => {
    currentUserMock.setAdmin(false)

    const job = mountMigrateJob(createVm(), { payload: undefined })

    expect(job.isRestricted).toBe(true)
    expect(job.canRun).toBe(false)
  })

  it('is set for a user without any privilege to receive a migration on a host', () => {
    currentUserMock.setAdmin(false)
    currentUserMock.privileges.value = [migrateSendPrivilege]

    const job = mountMigrateJob(createVm())

    expect(job.isRestricted).toBe(true)
    expect(job.canRun).toBe(false)
  })

  it('is not set for a user with the privileges to migrate the VM and to receive a migration', () => {
    currentUserMock.setAdmin(false)
    currentUserMock.privileges.value = [migrateSendPrivilege, migrateReceivePrivilege]

    const job = mountMigrateJob(createVm())

    expect(job.isRestricted).toBe(false)
    expect(job.canRun).toBe(true)
  })

  it('is set for a user allowed to receive a migration on the current host of the VM only', () => {
    currentUserMock.logInUser([
      migrateSendPrivilege,
      createPrivilege({ resource: 'host', action: 'migrate-receive', selector: `id:${HOST_ID}` }),
    ])

    const job = mountMigrateJob(createVm({ $container: HOST_ID }), { payload: undefined })

    expect(job.isRestricted).toBe(true)
    expect(job.canRun).toBe(false)
  })

  it('is not set for a user allowed to receive a migration on one of the other hosts', () => {
    currentUserMock.logInUser([
      migrateSendPrivilege,
      createPrivilege({ resource: 'host', action: 'migrate-receive', selector: `id:${OTHER_POOL_HOST_ID}` }),
    ])

    const job = mountMigrateJob(createVm({ $container: HOST_ID }), { payload: undefined })

    expect(job.isRestricted).toBe(false)
    expect(job.canRun).toBe(true)
  })

  it('is set for a user without any privilege to receive a migration while no host is listed', () => {
    currentUserMock.logInUser([migrateSendPrivilege])
    xoCollectionsMock.hosts.value = []

    const job = mountMigrateJob(createVm(), { payload: undefined })

    expect(job.isRestricted).toBe(true)
    expect(job.canRun).toBe(false)
  })

  it('is not set without any other host to migrate the VM to', () => {
    currentUserMock.logInUser([migrateSendPrivilege, migrateReceivePrivilege])
    xoCollectionsMock.hosts.value = [createHost({ id: HOST_ID, $pool: POOL_ID })]

    const job = mountMigrateJob(createVm({ $container: HOST_ID }), { payload: undefined })

    expect(job.isRestricted).toBe(false)
    expect(job.canRun).toBe(true)
  })

  it('is set even for a VM that cannot be migrated in its power state', () => {
    currentUserMock.setAdmin(false)

    const job = mountMigrateJob(createVm({ power_state: VM_POWER_STATE.PAUSED }))

    expect(job.isRestricted).toBe(true)
    expect(job.canRun).toBe(false)
  })
})

describe('run', () => {
  it('posts the payload to the migrate action and waits for the task', async () => {
    const vm = createVm()
    const job = mountMigrateJob(vm)

    await job.run()

    expect(fetchPostMock).toHaveBeenCalledWith(`vms/${vm.id}/actions/migrate`, payload)
    expect(monitorTaskMock).toHaveBeenCalledWith(`task-of-vms/${vm.id}/actions/migrate`)
  })

  it('retries only the original migration when the form changes during confirmation', async () => {
    const vm = createVm()
    const refusal = {
      operation: 'migrate',
      vm: { id: vm.id, name: 'web-1' },
      host: { id: HOST_ID, name: 'xcp2' },
      guard: 'firewall',
      reason: 'no firewall agent on host "xcp2"',
      bypass: { parameter: 'bypassFirewallCheck', allowed: true, who: 'XO administrators' },
    }
    fetchPostMock.mockRejectedValueOnce(new ApiError('Forbidden', { status: 403, cause: { data: refusal } }))
    const form = structuredClone(payloadWithMovedDisk)
    const job = mountMigrateJob(vm, { payload: form })

    overlayMock.getOverlay().open.mockImplementationOnce(async () => {
      form.hostId = OTHER_POOL_HOST_ID
      Object.assign(form.srIdByVdiId!, { 'vdi-1': 'sr-2' })
      return { event: 'onConfirm' as const }
    })

    await job.run()

    expect(fetchPostMock.mock.calls).toEqual([
      [`vms/${vm.id}/actions/migrate`, payloadWithMovedDisk],
      [`vms/${vm.id}/actions/migrate`, { ...payloadWithMovedDisk, bypassFirewallCheck: true }],
    ])
    expect(monitorTaskMock).toHaveBeenCalledWith(`task-of-vms/${vm.id}/actions/migrate`)
  })

  itRejectsWithRequestError('rejects when the task fails', {
    request: monitorTaskMock,
    errorMessage: 'VM_INCOMPATIBLE_WITH_THIS_HOST()',
    run: () => mountMigrateJob(createVm()).run(),
  })

  it('rejects before posting when there is no payload', async () => {
    const job = mountMigrateJob(createVm(), { payload: undefined })

    await expect(job.run()).rejects.toThrow(t('job:vm-migrate:missing-host'))
    expect(fetchPostMock).not.toHaveBeenCalled()
  })

  it('rejects before posting when the destination host is not in the collection', async () => {
    const job = mountMigrateJob(createVm(), { payload: unknownHostPayload })

    await expect(job.run()).rejects.toThrow(t('job:vm-migrate:missing-host'))
    expect(fetchPostMock).not.toHaveBeenCalled()
  })

  it('rejects before posting when the VM cannot be migrated', async () => {
    const job = mountMigrateJob(createVm({ power_state: VM_POWER_STATE.PAUSED }))

    await expect(job.run()).rejects.toThrow(t('job:vm-migrate:paused'))
    expect(fetchPostMock).not.toHaveBeenCalled()
  })
})
