import ApplianceEditProxyButton from '@/modules/appliance/components/actions/edit-proxy/ApplianceEditProxyButton.vue'
import { useEditProxy } from '@/modules/appliance/composables/use-edit-proxy.composable.ts'
import type { XoaProxy } from '@/modules/appliance/types/xoa-proxy.type.ts'
import { createJobStub } from '@/test/create-job-result.ts'
import { t } from '@/test/i18n.ts'
import { itRunsJobFromButton } from '@/test/job-button.ts'

// The composable runs the job editing the proxy, which calls the REST API
const editProxy = createJobStub(useEditProxy, result => ({
  openEditProxyDrawer: result.run,
  isEditingProxy: result.isRunning,
}))

const createProxy = (): XoaProxy => ({ protocol: 'http:', host: 'proxy.example.org', port: 3128 })

itRunsJobFromButton(ApplianceEditProxyButton, {
  targetProp: 'proxy',
  createTarget: createProxy,
  job: editProxy,
  offer: { label: t('action:edit-xoa-proxy'), icon: 'action:edit', accent: 'brand' },
  // The composable receives the proxy as a getter
  toJobTarget: proxy => proxy,
  disabledWhenCannotRun: false,
})
