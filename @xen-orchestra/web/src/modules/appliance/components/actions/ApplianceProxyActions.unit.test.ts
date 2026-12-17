import ApplianceProxyActions from '@/modules/appliance/components/actions/ApplianceProxyActions.vue'
import { useDeleteProxy } from '@/modules/appliance/composables/use-delete-proxy.composable.ts'
import { useEditProxy } from '@/modules/appliance/composables/use-edit-proxy.composable.ts'
import type { XoaProxy } from '@/modules/appliance/types/xoa-proxy.type.ts'
import { createJobStub } from '@/test/create-job-result.ts'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { findMenuEntries, openMoreActions } from '@/test/head-bar-actions.ts'
import { t } from '@/test/i18n.ts'
import { mount } from '@vue/test-utils'

// The composables run the jobs editing and deleting the proxy, which call the REST API
const editProxy = createJobStub(useEditProxy, result => ({
  openEditProxyDrawer: result.run,
  isEditingProxy: result.isRunning,
}))

const deleteProxy = createJobStub(useDeleteProxy, result => ({
  openDeleteProxyModal: result.run,
  isDeletingProxy: result.isRunning,
}))

const PROXY: XoaProxy = { protocol: 'http:', host: 'proxy.example.org', port: 3128 }

beforeEach(() => {
  editProxy.reset()
  deleteProxy.reset()
})

it('offers to edit, then to delete the proxy in the more actions menu', async () => {
  const wrapper = mount(ApplianceProxyActions, { props: { proxy: PROXY }, global: createGlobalTestConfig() })

  await openMoreActions(wrapper)

  expect(findMenuEntries(wrapper)).toEqual([t('action:edit-xoa-proxy'), t('action:delete-proxy')])
})
