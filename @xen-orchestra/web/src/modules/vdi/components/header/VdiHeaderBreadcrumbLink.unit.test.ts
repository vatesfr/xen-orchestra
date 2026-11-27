import type { FrontXoPbd } from '@/modules/pbd/remote-resources/use-xo-pbd-collection.ts'
import type { FrontXoPool } from '@/modules/pool/remote-resources/use-xo-pool-collection.ts'
import type { FrontXoSr } from '@/modules/storage-repository/remote-resources/use-xo-sr-collection.ts'
import VdiHeaderBreadcrumbLink from '@/modules/vdi/components/header/VdiHeaderBreadcrumbLink.vue'
import type { FrontXoVdi } from '@/modules/vdi/remote-resources/use-xo-vdi-collection.ts'
import type { FrontXoVdiSnapshot } from '@/modules/vdi/remote-resources/use-xo-vdi-snapshot-collection.ts'
import type { FrontXoVm } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import { VDI_PAGE_CONTEXT, type VdiPageContext } from '@/shared/constants.ts'
import { createPbd } from '@/test/create-pbd.ts'
import { createPool } from '@/test/create-pool.ts'
import { createSr } from '@/test/create-sr.ts'
import { createTestRouter } from '@/test/create-test-router.ts'
import { createVdiSnapshot } from '@/test/create-vdi-snapshot.ts'
import { createVdi } from '@/test/create-vdi.ts'
import { createVm } from '@/test/create-vm.ts'
import { findBreadcrumbItems } from '@/test/find-header.ts'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { t } from '@/test/i18n.ts'
import { mockXoCollections, xoCollectionsMock } from '@/test/mock-xo-collections.ts'
import VtsIcon from '@core/components/icon/VtsIcon.vue'
import UiLink from '@core/components/ui/link/UiLink.vue'
import { objectIcon } from '@core/icons'
import { findLinks } from '@core-test/find-links.ts'
import { VM_POWER_STATE } from '@vates/types'
import { mount } from '@vue/test-utils'

mockXoCollections('host', 'pbd', 'pool', 'sr')

beforeEach(() => {
  xoCollectionsMock.reset()
})

const pool = createPool({ id: 'pool-1' as FrontXoPool['id'], name_label: 'Production' })

const vm = createVm({ id: 'vm-1' as FrontXoVm['id'], name_label: 'Web server', power_state: VM_POWER_STATE.RUNNING })

const vdi = createVdi({ name_label: 'System disk' })

const vdiSnapshot = createVdiSnapshot({ name_label: 'System disk snapshot', $pool: pool.id })

const pbd = createPbd({ id: 'pbd-1' as FrontXoPbd['id'], SR: 'sr-42' as FrontXoPbd['SR'], attached: true })

const sr = createSr({ id: 'sr-42' as FrontXoSr['id'], name_label: 'Local storage', $pool: pool.id, $PBDs: [pbd.id] })

// The pool of `sr` and `vdiSnapshot`, and the PBD of `sr`, in the mocked collections
function seedPool() {
  xoCollectionsMock.pools.value = [pool]
  xoCollectionsMock.pbds.value = [pbd]
}

function mountBreadcrumb(props: {
  vm?: FrontXoVm
  sr?: FrontXoSr
  vdi?: FrontXoVdi
  vdiSnapshot?: FrontXoVdiSnapshot
  fromContext?: VdiPageContext
}) {
  return mount(VdiHeaderBreadcrumbLink, {
    props,
    global: createGlobalTestConfig({ router: createTestRouter() }),
  })
}

function findItems(wrapper: ReturnType<typeof mountBreadcrumb>) {
  return findBreadcrumbItems(wrapper).map(item => item.text())
}

describe('from a VM', () => {
  it('lists the VM, its VDIs then the VDI', () => {
    expect(findItems(mountBreadcrumb({ vm, vdi, fromContext: VDI_PAGE_CONTEXT.VM }))).toEqual([
      'Web server',
      t('vdis'),
      'System disk',
    ])
  })

  it('links the VM to its dashboard and to its VDIs tab', () => {
    expect(findLinks(mountBreadcrumb({ vm, vdi, fromContext: VDI_PAGE_CONTEXT.VM }))).toEqual([
      ['Web server', '/vm/vm-1/dashboard'],
      [t('vdis'), '/vm/vm-1/vdis'],
    ])
  })

  it('shows the VM with the icon of its power state', () => {
    const wrapper = mountBreadcrumb({ vm, vdi, fromContext: VDI_PAGE_CONTEXT.VM })

    expect(wrapper.getComponent(UiLink).getComponent(VtsIcon).props('name')).toBe(objectIcon('vm', 'running'))
  })
})

describe('from an SR', () => {
  it('lists the pool, its storage, the SR then the VDI', () => {
    seedPool()

    expect(findItems(mountBreadcrumb({ sr, vdi, fromContext: VDI_PAGE_CONTEXT.SR }))).toEqual([
      'Production',
      t('storage'),
      'Local storage',
      'System disk',
    ])
  })

  it('links the pool to its dashboard and storage, and the SR to its VDIs tab in the scope of its pool', () => {
    seedPool()

    expect(findLinks(mountBreadcrumb({ sr, vdi, fromContext: VDI_PAGE_CONTEXT.SR }))).toEqual([
      ['Production', '/pool/pool-1/dashboard'],
      [t('storage'), '/pool/pool-1/storage'],
      ['Local storage', '/sr/sr-42/vdis?from=pool'],
    ])
  })

  it('shows the SR with the icon of its connection status', () => {
    seedPool()

    const srLink = mountBreadcrumb({ sr, vdi, fromContext: VDI_PAGE_CONTEXT.SR })
      .findAllComponents(UiLink)
      .find(link => link.text() === 'Local storage')

    expect(srLink?.props('icon')).toBe(objectIcon('sr', 'connected'))
  })
})

describe('from a snapshot', () => {
  it('lists the VM, its snapshots then the VDI', () => {
    expect(findItems(mountBreadcrumb({ vm, vdi, fromContext: VDI_PAGE_CONTEXT.SNAPSHOT }))).toEqual([
      'Web server',
      t('snapshots'),
      'System disk',
    ])
  })

  it('links the VM to its dashboard and to its snapshots tab', () => {
    expect(findLinks(mountBreadcrumb({ vm, vdi, fromContext: VDI_PAGE_CONTEXT.SNAPSHOT }))).toEqual([
      ['Web server', '/vm/vm-1/dashboard'],
      [t('snapshots'), '/vm/vm-1/snapshots'],
    ])
  })
})

describe('from a VDI snapshot', () => {
  it('lists the pool, its storage then the VDI snapshot', () => {
    seedPool()

    expect(findItems(mountBreadcrumb({ vdiSnapshot, fromContext: VDI_PAGE_CONTEXT.VDI_SNAPSHOT }))).toEqual([
      'Production',
      t('storage'),
      'System disk snapshot',
    ])
  })

  it('links the pool to its dashboard and storage', () => {
    seedPool()

    expect(findLinks(mountBreadcrumb({ vdiSnapshot, fromContext: VDI_PAGE_CONTEXT.VDI_SNAPSHOT }))).toEqual([
      ['Production', '/pool/pool-1/dashboard'],
      [t('storage'), '/pool/pool-1/storage'],
    ])
  })

  it('names an unnamed VDI snapshot as unknown', () => {
    seedPool()

    const wrapper = mountBreadcrumb({
      vdiSnapshot: { ...vdiSnapshot, name_label: '' },
      fromContext: VDI_PAGE_CONTEXT.VDI_SNAPSHOT,
    })

    expect(findItems(wrapper).at(-1)).toBe(t('unknown'))
  })
})

describe('fallback', () => {
  it.each([
    { context: 'without a context', props: { vm, sr, vdi } },
    { context: 'from a VM, without the VM', props: { vdi, fromContext: VDI_PAGE_CONTEXT.VM } },
    { context: 'from a snapshot, without the VM', props: { vdi, fromContext: VDI_PAGE_CONTEXT.SNAPSHOT } },
    { context: 'from an SR, without the SR', props: { vdi, fromContext: VDI_PAGE_CONTEXT.SR } },
    { context: 'from an SR whose pool is unknown', props: { sr, vdi, fromContext: VDI_PAGE_CONTEXT.SR } },
  ])('only shows the VDI, without link — $context', ({ props }) => {
    const wrapper = mountBreadcrumb(props)

    expect(findItems(wrapper)).toEqual(['System disk'])
    expect(findLinks(wrapper)).toEqual([])
  })

  it('shows nothing to link from a VDI snapshot whose pool is unknown', () => {
    const wrapper = mountBreadcrumb({ vdiSnapshot, fromContext: VDI_PAGE_CONTEXT.VDI_SNAPSHOT })

    expect(findItems(wrapper)).toEqual([''])
    expect(findLinks(wrapper)).toEqual([])
  })
})
