import { useBrowserMediaCdDrive } from '@/modules/browser-media/composables/use-browser-media-cd-drive.composable.ts'
import {
  type FrontXoBrowserMedia,
  useXoBrowserMediaCollection,
} from '@/modules/browser-media/remote-resources/use-xo-browser-media-collection.ts'
import {
  type LocalBrowserMedia,
  useBrowserMediaSessionsStore,
} from '@/modules/browser-media/stores/browser-media-sessions.store.ts'
import { useXoUserCollection } from '@/modules/user/remote-resources/use-xo-user-collection.ts'
import type { FrontXoVbd } from '@/modules/vbd/remote-resources/use-xo-vbd-collection.ts'
import type { FrontXoVm } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import { createVbd } from '@/test/create-vbd.ts'
import { createVm } from '@/test/create-vm.ts'
import { mockXoVmDeviceCollections, vmDeviceCollectionsMock } from '@/test/mock-xo-vm-device-collections.ts'
import { mountComposable } from '@/test/mount-composable.ts'
import { seedVmDisks } from '@/test/seed-vm-disks.ts'
import { mockedExport } from '@/test/spy-on-module.ts'
import { formatSize } from '@core/utils/size.util.ts'
import { formatDateTime } from '@core/utils/time.util.ts'
import type { XoBrowserMediaSession, XoUser } from '@vates/types'
import { nextTick } from 'vue'
import { useI18n } from 'vue-i18n'

mockXoVmDeviceCollections('vbd', 'vdi')

const getBrowserMediaByVmId = vi.fn()
const reloadBrowserMediaSessions = vi.fn()
const getUserById = vi.fn()

const SESSION_ID = 'session-1' as XoBrowserMediaSession['id']

const EMPTY_CD_DRIVE = createVbd({ id: 'vbd-cd' as FrontXoVbd['id'], is_cd_drive: true, VDI: undefined })

beforeEach(() => {
  getBrowserMediaByVmId.mockReset()
  reloadBrowserMediaSessions.mockReset().mockResolvedValue(undefined)
  getUserById.mockReset()
  mockedExport(useXoBrowserMediaCollection).mockReturnValue({ getBrowserMediaByVmId, reloadBrowserMediaSessions })
  mockedExport(useXoUserCollection).mockReturnValue({ getUserById })
  vmDeviceCollectionsMock.reset()
  vmDeviceCollectionsMock.vbds.value = [EMPTY_CD_DRIVE]
})

function mountCdDrive(vm: FrontXoVm, localSession?: Omit<LocalBrowserMedia, 'vmId'>) {
  return mountComposable(() => {
    const store = useBrowserMediaSessionsStore()

    if (localSession !== undefined) {
      store.localSessions.set(vm.id, { vmId: vm.id, ...localSession })
    }

    return { ...useBrowserMediaCdDrive(vm), store, t: useI18n().t }
  })
}

function createServerSession(overrides: Partial<FrontXoBrowserMedia> = {}) {
  return {
    id: 'session-2',
    name: 'windows.iso',
    size: 4096,
    userId: 'user-2',
    createdAt: 1_700_000_000_000,
    bytesRead: 2048,
    status: 'inserted',
    vmId: 'vm-123',
    vdiId: 'vdi-2',
    insertedAt: 1_700_000_000_000,
    ...overrides,
  } as FrontXoBrowserMedia
}

const createVmWithCdDrive = () => createVm({ $VBDs: [EMPTY_CD_DRIVE.id] as FrontXoVm['$VBDs'] })

describe('servedIso', () => {
  it('is the ISO served by this tab, with its own stats', () => {
    const { wrapper } = mountCdDrive(createVmWithCdDrive(), {
      name: 'debian.iso',
      size: 4096,
      status: 'inserted',
      sessionId: SESSION_ID,
      insertedAt: 1_700_000_000_000,
      bytesRead: 1024,
    })

    expect(wrapper.vm.servedIso).toMatchObject({ isLocal: true, name: 'debian.iso', status: 'inserted-here' })
    expect(wrapper.vm.servedIsoStatus).toBe(wrapper.vm.t('browser-media:status:inserted'))
    expect(wrapper.vm.servedIsoStats).toBe(
      wrapper.vm.t('browser-media:stats', { since: formatDateTime(1_700_000_000_000), size: formatSize(1024, 1) })
    )
  })

  it('is the ISO another browser serves, with the name of its user', () => {
    getBrowserMediaByVmId.mockReturnValue(createServerSession())
    getUserById.mockImplementation((id: XoUser['id']) => (id === 'user-2' ? { name: 'alice' } : undefined))

    const { wrapper } = mountCdDrive(createVmWithCdDrive())

    expect(wrapper.vm.servedIso).toMatchObject({ isLocal: false, name: 'windows.iso', status: 'inserted-elsewhere' })
    expect(wrapper.vm.servedIsoStatus).toBe(wrapper.vm.t('browser-media:served-by-another-browser', { user: 'alice' }))
  })

  it('ignores a session of xo-server this tab already ended', () => {
    getBrowserMediaByVmId.mockReturnValue(createServerSession({ id: SESSION_ID }))

    const vm = createVmWithCdDrive()
    const { wrapper } = mountCdDrive(vm, {
      name: 'debian.iso',
      size: 4096,
      status: 'inserting',
      sessionId: SESSION_ID,
      bytesRead: 0,
    })
    wrapper.vm.store.cancel(vm.id)

    expect(wrapper.vm.servedIso).toBeUndefined()
  })
})

describe('isInserting', () => {
  it('is true until the ISO of this tab is inserted', () => {
    const { wrapper } = mountCdDrive(createVmWithCdDrive(), {
      name: 'debian.iso',
      size: 4096,
      status: 'connecting',
      bytesRead: 0,
    })

    expect(wrapper.vm.isInserting).toBe(true)
  })

  it('is false for an ISO another browser is inserting', () => {
    getBrowserMediaByVmId.mockReturnValue(createServerSession({ status: 'inserting' } as Partial<FrontXoBrowserMedia>))

    const { wrapper } = mountCdDrive(createVmWithCdDrive())

    expect(wrapper.vm.isInserting).toBe(false)
  })
})

describe('errorMessage', () => {
  it('says why the ISO of this tab was ejected', () => {
    const { wrapper } = mountCdDrive(createVmWithCdDrive(), {
      name: 'debian.iso',
      size: 4096,
      status: 'ended',
      bytesRead: 0,
      error: { reason: 'idle' },
    })

    expect(wrapper.vm.errorMessage).toBe(wrapper.vm.t('browser-media:ended:idle', { name: 'debian.iso' }))
  })
})

describe('insertedVdiName', () => {
  it('is the name of an ISO inserted by other means', () => {
    const vm = createVm({ $VBDs: seedVmDisks([{ vbd: { is_cd_drive: true }, vdi: { name_label: 'ubuntu.iso' } }]) })
    const { wrapper } = mountCdDrive(vm)

    expect(wrapper.vm.insertedVdiName).toBe('ubuntu.iso')
  })
})

describe('hasCdDrive', () => {
  it('is false for a VM without CD drive', () => {
    const { wrapper } = mountCdDrive(createVm({ $VBDs: seedVmDisks([{ vbd: { is_cd_drive: false } }]) }))

    expect(wrapper.vm.hasCdDrive).toBe(false)
  })
})

describe('reloading the browser media', () => {
  it('happens as soon as the CD drive changes, e.g. as another browser inserts an ISO', async () => {
    mountCdDrive(createVmWithCdDrive())
    vmDeviceCollectionsMock.vbds.value = [{ ...EMPTY_CD_DRIVE, VDI: 'vdi-2' as FrontXoVbd['VDI'] }]
    await nextTick()

    expect(reloadBrowserMediaSessions).toHaveBeenCalled()
  })
})

describe('following a session another browser is ejecting', () => {
  it('reloads the browser media until xo-server has released it', async () => {
    vi.useFakeTimers()
    getBrowserMediaByVmId.mockReturnValue(createServerSession({ status: 'ejecting' } as Partial<FrontXoBrowserMedia>))

    mountCdDrive(createVmWithCdDrive())
    await vi.advanceTimersByTimeAsync(4_100)

    expect(reloadBrowserMediaSessions).toHaveBeenCalledTimes(2)
    vi.useRealTimers()
  })
})
