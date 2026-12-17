import type { FrontXoHost } from '@/modules/host/remote-resources/use-xo-host-collection.ts'
import { useNewSrProbe } from '@/modules/storage-repository/form/new/use-new-sr-probe.ts'
import type { NewSrFormData } from '@/modules/storage-repository/types/xo-sr-create.type.ts'
import { ApiError } from '@/shared/error/api.error.ts'
import { fetchPost } from '@/shared/utils/fetch.util.ts'
import { mountComposable } from '@/test/mount-composable.ts'
import { mockedExport } from '@/test/spy-on-module.ts'
import { SR_ACCESS_MODE } from '@core/types/storage-repository.type.ts'
import { flushPromises } from '@vue/test-utils'
import { reactive } from 'vue'

const post = mockedExport(fetchPost)

const HOST_ID = 'host-123' as FrontXoHost['id']

const IQN = { iqn: 'iqn.2026-01.com.example:storage', ip: '10.0.0.2' }

const LUN = { id: '0', vendor: 'LIO-ORG', serial: 'abc', size: '1073741824', scsiId: '36001405' }

const HBA_DEVICE = {
  hba: 'host1',
  id: '0',
  lun: 0,
  path: '/dev/sdc',
  scsiId: '36001406',
  serial: 'def',
  size: 1073741824,
  vendor: 'QEMU',
}

const PROBE_RESULTS: Record<string, unknown> = {
  [`hosts/${HOST_ID}/actions/probe_nfs?sync=true`]: [{ path: '/export', acl: '*' }],
  [`hosts/${HOST_ID}/actions/probe_iscsi_iqns?sync=true`]: [IQN],
  [`hosts/${HOST_ID}/actions/probe_iscsi_luns?sync=true`]: [LUN],
  [`hosts/${HOST_ID}/actions/probe_iscsi_exists?sync=true`]: ['sr-1', 'sr-2'],
  [`hosts/${HOST_ID}/actions/probe_hba?sync=true`]: [HBA_DEVICE],
  [`hosts/${HOST_ID}/actions/probe_hba_exists?sync=true`]: [],
  [`hosts/${HOST_ID}/actions/probe_zfs?sync=true`]: { tank: { mountpoint: '/tank' } },
}

beforeEach(() => {
  post.mockImplementation(async (endpoint: string) => PROBE_RESULTS[endpoint])
})

function mountProbe(overrides: Partial<NewSrFormData> = {}) {
  const formData = reactive<NewSrFormData>({
    poolId: undefined,
    hostId: HOST_ID,
    accessMode: SR_ACCESS_MODE.SHARED,
    type: undefined,
    name: 'My SR',
    description: '',
    device: '',
    server: 'nas',
    path: '',
    username: '',
    password: '',
    useAuth: false,
    preferredImageFormats: '',
    nfsVersion: '',
    nfsOptions: '',
    serverPath: '',
    subdirectory: '',
    port: '',
    iqn: undefined,
    scsiId: '',
    zfsLocation: '',
    ...overrides,
  })

  const probe = mountComposable(() => useNewSrProbe(formData)).wrapper.vm

  return { formData, probe }
}

function deferProbe(endpoint: string) {
  let resolveProbe!: (result: unknown) => void
  const promise = new Promise(resolve => {
    resolveProbe = resolve
  })
  const answer = post.getMockImplementation()

  post.mockImplementation(async (requested: string, ...args) =>
    requested.includes(endpoint) ? promise : answer?.(requested, ...args)
  )

  return resolveProbe
}

function expectProbed(probe: string, body?: object) {
  expect(post).toHaveBeenCalledWith(`hosts/${HOST_ID}/actions/probe_${probe}?sync=true`, body)
}

describe('useNewSrProbe', () => {
  it('probes nothing before an SR type needing it is chosen', async () => {
    mountProbe({ type: 'smb' })
    await flushPromises()

    expect(post).not.toHaveBeenCalled()
  })

  it('probes the HBA devices, picks the only one and checks the SRs it holds', async () => {
    const { formData, probe } = mountProbe({ type: 'hba' })
    await flushPromises()

    expectProbed('hba', undefined)
    expect(probe.hbaDevices).toEqual([HBA_DEVICE])
    expect(formData.scsiId).toBe(HBA_DEVICE.scsiId)
    expectProbed('hba_exists', { scsiId: HBA_DEVICE.scsiId })
    expect(probe.existingSrUuids).toEqual([])
  })

  it('probes the ZFS pools of the host', async () => {
    const { probe } = mountProbe({ type: 'zfs' })
    await flushPromises()

    expect(probe.zfsPools).toEqual({ tank: { mountpoint: '/tank' } })
  })

  it('scans the exports of an NFS server with the chosen NFS version', async () => {
    const { probe } = mountProbe({ type: 'nfs', nfsVersion: '4.1' })

    await probe.scanServer()

    expectProbed('nfs', { server: 'nas', nfsVersion: '4.1' })
    expect(probe.nfsExports).toEqual([{ path: '/export', acl: '*' }])
  })

  it('forgets the scan and the chosen export once the server changes', async () => {
    const { formData, probe } = mountProbe({ type: 'nfs' })
    await probe.scanServer()
    formData.serverPath = '/export'

    formData.server = 'other-nas'
    await flushPromises()

    expect(probe.nfsExports).toBeUndefined()
    expect(formData.serverPath).toBe('')
  })

  it('follows an iSCSI target down to the SRs already on its only LUN', async () => {
    const { formData, probe } = mountProbe({
      type: 'iscsi',
      port: '3261',
      useAuth: true,
      username: 'chap',
      password: 'secret',
    })
    const target = { port: 3261, chapUser: 'chap', chapPassword: 'secret' }

    await probe.scanServer()
    await flushPromises()

    expectProbed('iscsi_iqns', { targetIp: 'nas', ...target })
    expect(formData.iqn).toEqual(IQN)
    expectProbed('iscsi_luns', { targetIp: IQN.ip, targetIqn: IQN.iqn, ...target })
    expect(formData.scsiId).toBe(LUN.scsiId)
    expectProbed('iscsi_exists', { targetIp: IQN.ip, targetIqn: IQN.iqn, scsiId: LUN.scsiId, ...target })
    expect(probe.existingSrUuids).toEqual(['sr-1', 'sr-2'])
  })

  it('drops the devices of a host that was left before they came', async () => {
    const resolveFirstHost = deferProbe('probe_hba?')
    const { formData, probe } = mountProbe({ type: 'hba' })
    await flushPromises()
    post.mockImplementation(async (endpoint: string) =>
      endpoint.includes('probe_hba?') ? [{ ...HBA_DEVICE, scsiId: 'other' }] : []
    )

    formData.hostId = 'other-host' as FrontXoHost['id']
    await flushPromises()
    resolveFirstHost([HBA_DEVICE])
    await flushPromises()

    expect(formData.scsiId).toBe('other')
    expect(probe.isProbing).toBe(false)
  })

  it('drops the SRs of a LUN that was left before they came', async () => {
    const resolveFirstLun = deferProbe('probe_iscsi_exists')
    const { formData, probe } = mountProbe({ type: 'iscsi' })
    await probe.scanServer()
    await flushPromises()
    post.mockImplementation(async (endpoint: string) => (endpoint.includes('probe_iscsi_exists') ? [] : undefined))

    formData.scsiId = 'other-lun'
    await flushPromises()
    resolveFirstLun(['sr-1'])
    await flushPromises()

    expect(probe.existingSrUuids).toEqual([])
  })

  it('keeps the SRs of a device unknown while they are checked', async () => {
    const resolveCheck = deferProbe('probe_hba_exists')
    const { probe } = mountProbe({ type: 'hba' })
    await flushPromises()

    expect(probe.existingSrUuids).toBeUndefined()

    resolveCheck(['sr-1'])
    await probe.waitForExistingSrsCheck()

    expect(probe.existingSrUuids).toEqual(['sr-1'])
  })

  it('keeps the SRs of a device unknown when they could not be checked', async () => {
    post.mockImplementation(async (endpoint: string) => {
      if (endpoint.includes('probe_hba_exists')) {
        throw new ApiError('Forbidden', { status: 403, cause: { error: 'forbidden' } })
      }

      return [HBA_DEVICE]
    })
    const { probe } = mountProbe({ type: 'hba' })
    await flushPromises()

    expect(probe.existingSrUuids).toBeUndefined()
    expect(probe.probeError).toBe('forbidden')
  })

  it('reports why a probe failed', async () => {
    post.mockRejectedValue(new ApiError('Internal Server Error', { status: 500, cause: { error: 'host unreachable' } }))
    const { probe } = mountProbe({ type: 'zfs' })
    await flushPromises()

    expect(probe.probeError).toBe('host unreachable')
    expect(probe.isProbing).toBe(false)
  })
})
