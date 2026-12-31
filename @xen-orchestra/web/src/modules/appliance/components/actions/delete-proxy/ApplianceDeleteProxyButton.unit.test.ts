import ApplianceDeleteProxyButton from '@/modules/appliance/components/actions/delete-proxy/ApplianceDeleteProxyButton.vue'
import { useDeleteProxy } from '@/modules/appliance/composables/use-delete-proxy.composable.ts'
import type { XoaProxy } from '@/modules/appliance/types/xoa-proxy.type.ts'
import { createJobStub } from '@/test/create-job-result.ts'
import { t } from '@/test/i18n.ts'
import { itRunsJobFromButton } from '@/test/job-button.ts'

// The composable runs the job deleting the proxy, which calls the REST API
const deleteProxy = createJobStub(useDeleteProxy, result => ({
  openDeleteProxyModal: result.run,
  isDeletingProxy: result.isRunning,
}))

const createProxy = (): XoaProxy => ({ protocol: 'http:', host: 'proxy.example.org', port: 3128 })

itRunsJobFromButton(ApplianceDeleteProxyButton, {
  targetProp: 'proxy',
  createTarget: createProxy,
  job: deleteProxy,
  offer: { label: t('action:delete-proxy'), icon: 'action:delete', accent: 'danger' },
  // The composable receives the proxy as a getter
  toJobTarget: proxy => proxy,
  // The button only opens the modal: the job runs once it is confirmed
  disabledWhenCannotRun: false,
})
