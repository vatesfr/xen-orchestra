import { useXoaVm } from '@/modules/appliance/composables/use-xoa-vm.composable.ts'
import { useRestoreVmBackupArchiveLiveForm } from '@/modules/backup-archive/form/restore/use-restore-vm-backup-archive-live-form.ts'
import type { FrontXoVmBackupArchive } from '@/modules/backup-archive/remote-resources/use-xo-vm-backup-archive-collection.ts'
import type { FrontXoHost } from '@/modules/host/remote-resources/use-xo-host-collection.ts'
import type { FrontXoSr } from '@/modules/storage-repository/remote-resources/use-xo-sr-collection.ts'
import type { FrontXoVm } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import { createBr } from '@/test/create-br.ts'
import { createHost } from '@/test/create-host.ts'
import { createPool, OTHER_POOL_ID } from '@/test/create-pool.ts'
import { createProxy } from '@/test/create-proxy.ts'
import { createSr } from '@/test/create-sr.ts'
import { createVmBackupArchive } from '@/test/create-vm-backup-archive.ts'
import { createVm } from '@/test/create-vm.ts'
import { backupJobFormCollectionsMock, mockBackupJobFormCollections } from '@/test/mock-backup-job-form-collections.ts'
import { xoCollectionsMock } from '@/test/mock-xo-collections.ts'
import { proxyCollectionMock } from '@/test/mock-xo-proxy-collection.ts'
import { vmCollectionMock } from '@/test/mock-xo-vm-collection.ts'
import { mountComposableWithI18n } from '@/test/mount-composable.ts'
import { mockedExport } from '@/test/spy-on-module.ts'
import { nextTick, ref } from 'vue'

mockBackupJobFormCollections()

const MASTER = createHost({ id: 'host-master' as FrontXoHost['id'] })
const SECONDARY = createHost({ id: 'host-secondary' as FrontXoHost['id'] })
const OTHER_HOST = createHost({ id: 'host-other-pool' as FrontXoHost['id'], $pool: OTHER_POOL_ID })

const SHARED_SR = createSr({ id: 'sr-shared' as FrontXoSr['id'], shared: true, $container: MASTER.$pool })
const MASTER_SR = createSr({ id: 'sr-master' as FrontXoSr['id'], $container: MASTER.id })
const SECONDARY_SR = createSr({ id: 'sr-secondary' as FrontXoSr['id'], $container: SECONDARY.id })
const LIVE_MOUNT_SR = createSr({
  id: 'sr-live-mount' as FrontXoSr['id'],
  $container: MASTER.id,
  other_config: { 'xo:live-mount': 'true' },
})
const OTHER_POOL_SR = createSr({
  id: 'sr-other-pool' as FrontXoSr['id'],
  $pool: OTHER_POOL_ID,
  $container: OTHER_HOST.id,
})

const POOL = createPool({ master: MASTER.id, default_SR: MASTER_SR.id })
const OTHER_POOL = createPool({ id: OTHER_POOL_ID, master: OTHER_HOST.id, default_SR: OTHER_POOL_SR.id })

const DISK_IDS = ['disk-1', 'disk-2'] as const

const ARCHIVE = createVmBackupArchive({
  disks: DISK_IDS.map(id => ({ id, name: id, uuid: `uuid-${id}` as FrontXoVmBackupArchive['disks'][number]['uuid'] })),
})

function setXoaVm(vm: FrontXoVm | undefined) {
  mockedExport(useXoaVm).mockReturnValue({ xoaVm: ref(vm) })
}

function mountLiveForm() {
  return mountComposableWithI18n(() => useRestoreVmBackupArchiveLiveForm(ARCHIVE))
}

type LiveForm = ReturnType<typeof mountLiveForm>

async function selectPool(form: LiveForm, poolId = POOL.id) {
  form.formData.poolId = poolId
  await nextTick()
}

async function selectHost(form: LiveForm, hostId: FrontXoHost['id']) {
  form.formData.hostId = hostId
  await nextTick()
}

function getCacheSrIds(form: LiveForm) {
  return form.cacheStorageRepositories.map(sr => sr.id)
}

beforeEach(() => {
  backupJobFormCollectionsMock.reset()
  xoCollectionsMock.pools.value = [POOL, OTHER_POOL]
  xoCollectionsMock.hosts.value = [MASTER, SECONDARY, OTHER_HOST]
  xoCollectionsMock.srs.value = [SHARED_SR, MASTER_SR, SECONDARY_SR, LIVE_MOUNT_SR, OTHER_POOL_SR]
  setXoaVm(undefined)
})

describe('cache storages', () => {
  it('are the ones the VM running XO can reach, whichever the destination', async () => {
    setXoaVm(createVm({ $pool: OTHER_POOL_ID, $container: OTHER_HOST.id }))
    const form = mountLiveForm()

    await selectPool(form)

    expect(getCacheSrIds(form)).toEqual([OTHER_POOL_SR.id])
  })

  it('are the ones the VM of the proxy can reach, when the backup repository has one', async () => {
    const proxyVm = createVm({ id: 'vm-proxy' as FrontXoVm['id'], $container: SECONDARY.id })
    const proxy = createProxy({ vmUuid: proxyVm.id })
    proxyCollectionMock.proxies.value = [proxy]
    vmCollectionMock.vms.value = [proxyVm]
    backupJobFormCollectionsMock.backupRepositories.value = [createBr({ proxy: proxy.id })]
    setXoaVm(createVm({ $pool: OTHER_POOL_ID, $container: OTHER_HOST.id }))
    const form = mountLiveForm()

    await selectPool(form)

    expect(getCacheSrIds(form)).toEqual([SHARED_SR.id, SECONDARY_SR.id])
  })

  it('are the ones of the selected host, when the VM running XO is unknown', async () => {
    const form = mountLiveForm()

    await selectPool(form)

    expect(form.formData.hostId).toBe(MASTER.id)
    expect(getCacheSrIds(form)).toEqual([SHARED_SR.id, MASTER_SR.id])

    await selectHost(form, SECONDARY.id)

    expect(getCacheSrIds(form)).toEqual([SHARED_SR.id, SECONDARY_SR.id])
  })
})

describe('selected cache storage', () => {
  it('is the default SR of the pool', async () => {
    const form = mountLiveForm()

    await selectPool(form)

    expect(form.formData.cacheSrId).toBe(MASTER_SR.id)
  })

  it('is cleared when neither it nor the default SR can be reached from the new host', async () => {
    const form = mountLiveForm()
    await selectPool(form)

    await selectHost(form, SECONDARY.id)

    expect(form.formData.cacheSrId).toBeUndefined()
  })

  it('goes back to the default SR of the new pool', async () => {
    const form = mountLiveForm()
    await selectPool(form)
    form.formData.cacheSrId = SHARED_SR.id

    await selectPool(form, OTHER_POOL_ID)

    expect(form.formData.cacheSrId).toBe(OTHER_POOL_SR.id)
  })

  it('is kept when it can still be reached from the new host', async () => {
    const form = mountLiveForm()
    await selectPool(form)
    form.formData.cacheSrId = SHARED_SR.id

    await selectHost(form, SECONDARY.id)

    expect(form.formData.cacheSrId).toBe(SHARED_SR.id)
  })

  it('is cleared on the disks which can no longer use it', async () => {
    const form = mountLiveForm()
    await selectPool(form)
    form.setDiskSr('disk-1', MASTER_SR.id)
    form.setDiskSr('disk-2', SHARED_SR.id)

    await selectHost(form, SECONDARY.id)

    expect(form.formData.disks.map(disk => disk.srId)).toEqual([undefined, SHARED_SR.id])
  })
})

describe('validate', () => {
  it('requires a cache storage when a disk is used in read-write', async () => {
    const form = mountLiveForm()
    await selectPool(form)
    form.setDiskAction('disk-1', 'read-only')
    form.formData.cacheSrId = undefined

    expect(await form.validate()).toBe(false)
    expect(form.bindings.cacheSrId.error).toMatchObject({ content: form.t('cache-storage-required') })
  })

  it('does not require a cache storage when no disk is used in read-write', async () => {
    const form = mountLiveForm()
    await selectPool(form)
    form.setDiskAction('disk-1', 'read-only')
    form.setDiskAction('disk-2', 'skip')
    form.formData.cacheSrId = undefined

    expect(await form.validate()).toBe(true)
  })
})

describe('restorePayload', () => {
  it('gives a cache storage to the read-write disks only, their own one first', async () => {
    const form = mountLiveForm()
    await selectPool(form)
    form.setDiskSr('disk-1', SHARED_SR.id)

    expect(form.restorePayload?.body.targetByDiskUuid).toEqual({
      'uuid-disk-1': { type: 'live-mount', hostId: MASTER.id, cacheSrId: SHARED_SR.id },
      'uuid-disk-2': { type: 'live-mount', hostId: MASTER.id, cacheSrId: MASTER_SR.id },
    })

    form.setDiskAction('disk-1', 'read-only')
    form.setDiskAction('disk-2', 'skip')

    expect(form.restorePayload?.body.targetByDiskUuid).toEqual({
      'uuid-disk-1': { type: 'live-mount', hostId: MASTER.id },
      'uuid-disk-2': { type: 'ignore' },
    })
  })
})
