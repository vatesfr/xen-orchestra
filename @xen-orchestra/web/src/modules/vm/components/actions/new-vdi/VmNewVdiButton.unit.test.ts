import { useVdiCreateOrImport } from '@/modules/vdi/composables/use-vdi-create-or-import.composable.ts'
import VmNewVdiButton from '@/modules/vm/components/actions/new-vdi/VmNewVdiButton.vue'
import { createJobStub } from '@/test/create-job-result.ts'
import { createVm } from '@/test/create-vm.ts'
import { t } from '@/test/i18n.ts'
import { itRunsJobFromButton } from '@/test/job-button.ts'
import MenuTrigger from '@core/components/menu/MenuTrigger.vue'

// The composable runs the creation job, which calls the REST API
const vdiCreateOrImport = createJobStub(useVdiCreateOrImport, result => ({
  openCreateOrImportDrawer: result.run,
  isCreatingVdi: result.isRunning,
}))

itRunsJobFromButton(VmNewVdiButton, {
  targetProp: 'vm',
  createTarget: createVm,
  getButton: wrapper => wrapper.getComponent(MenuTrigger),
  job: vdiCreateOrImport,
  offer: { label: t('action:create-or-import-new-vdi'), icon: 'fa:plus' },
  // The composable receives its target as a getter
  toJobTarget: vm => ({ vm }),
  disabledWhenCannotRun: false,
})
