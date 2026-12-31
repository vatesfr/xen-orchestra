import type { FrontXoSr } from '@/modules/storage-repository/remote-resources/use-xo-sr-collection.ts'
import VdisTable from '@/modules/vdi/components/list/VdisTable.vue'
import type { FrontXoVdi } from '@/modules/vdi/remote-resources/use-xo-vdi-collection.ts'
import { VDI_PAGE_CONTEXT, type VdiPageContext } from '@/shared/constants.ts'
import { createSr } from '@/test/create-sr.ts'
import { createTestRouter } from '@/test/create-test-router.ts'
import { createVdi } from '@/test/create-vdi.ts'
import { createVm } from '@/test/create-vm.ts'
import { findTableColumn, findTableColumnCells, findTableHeaders } from '@/test/find-table-cells.ts'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { t } from '@/test/i18n.ts'
import { mockVdiConfigurationCollections, VDI_SR_NAME } from '@/test/mock-vdi-configuration-collections.ts'
import { xoCollectionsMock } from '@/test/mock-xo-collections.ts'
import { mockXoTaskUtils, taskUtilsMock } from '@/test/mock-xo-task-utils.ts'
import UiLink from '@core/components/ui/link/UiLink.vue'
import { mount } from '@vue/test-utils'

// The task collection, reached by the jobs of the row actions, would open an SSE subscription
mockXoTaskUtils()

mockVdiConfigurationCollections()

beforeEach(() => {
  taskUtilsMock.reset()
})

function mountTable({
  vdis = [createVdi()],
  fromContext = VDI_PAGE_CONTEXT.VM,
  router = createTestRouter(),
}: { vdis?: FrontXoVdi[]; fromContext?: VdiPageContext; router?: ReturnType<typeof createTestRouter> } = {}) {
  return mount(VdisTable, {
    props: { vdis, vm: fromContext === VDI_PAGE_CONTEXT.VM ? createVm() : undefined, fromContext },
    global: createGlobalTestConfig({ router }),
  })
}

describe('storage repository', () => {
  it('links each VDI of a VM to its storage repository, with the icon of its connection status', () => {
    const link = findTableColumnCells(mountTable(), t('storage-repository'))[0].getComponent(UiLink)

    expect([link.text(), link.attributes('href'), link.props('icon')]).toEqual([
      VDI_SR_NAME,
      '/sr/sr-1/general',
      'object:sr:disconnected',
    ])
  })

  it('shows no link when the storage repository is unknown', () => {
    xoCollectionsMock.srs.value = []

    const cell = findTableColumnCells(mountTable(), t('storage-repository'))[0]

    expect(cell.text()).toBe('')
    expect(cell.findComponent(UiLink).exists()).toBe(false)
  })

  it('is not repeated for the VDIs of a storage repository', () => {
    const headers = findTableHeaders(mountTable({ fromContext: VDI_PAGE_CONTEXT.SR }))

    expect(headers).toContain(t('vdis'))
    expect(headers).not.toContain(t('storage-repository'))
  })

  it('sorts the VDIs by the name of their storage repository', async () => {
    xoCollectionsMock.srs.value = [
      createSr({ id: 'sr-1' as FrontXoSr['id'], name_label: 'Beta SR' }),
      createSr({ id: 'sr-2' as FrontXoSr['id'], name_label: 'Alpha SR' }),
    ]

    const router = createTestRouter()

    await router.push({ path: '/', query: { 'vdis.sort': 'sr,asc' } })

    const wrapper = mountTable({
      vdis: [
        createVdi({ id: 'vdi-1' as FrontXoVdi['id'], $SR: 'sr-1' as FrontXoVdi['$SR'] }),
        createVdi({ id: 'vdi-2' as FrontXoVdi['id'], $SR: 'sr-2' as FrontXoVdi['$SR'] }),
      ],
      router,
    })

    expect(findTableColumn(wrapper, t('storage-repository'))).toEqual(['Alpha SR', 'Beta SR'])
  })
})
