import VdiCreateOrImportButton from '@/modules/vdi/components/actions/create-or-import/VdiCreateOrImportButton.vue'
import { useVdiCreateOrImport } from '@/modules/vdi/composables/use-vdi-create-or-import.composable.ts'
import type { VdiFormTarget } from '@/modules/vdi/utils/vdi-form-target.util.ts'
import { createJobStub, toJobComposableResult } from '@/test/create-job-result.ts'
import { t } from '@/test/i18n.ts'
import { itRunsJobFromButton } from '@/test/job-button.ts'
import { VDI_FORM_VM } from '@/test/vdi-form-fixtures.ts'
import VtsActionButton from '@core/components/action-button/VtsActionButton.vue'

// The composable runs the creation job, which calls the REST API
const vdiCreateOrImport = createJobStub(useVdiCreateOrImport, result =>
  toJobComposableResult(result, 'openCreateOrImportDrawer', 'isCreatingVdi')
)

const mountButton = itRunsJobFromButton<VdiFormTarget>(VdiCreateOrImportButton, {
  targetProp: 'target',
  createTarget: () => ({ vm: VDI_FORM_VM }),
  job: vdiCreateOrImport,
  offer: { label: t('action:create-or-import-new-vdi'), icon: 'fa:plus' },
  // The composable receives the target as a getter
  toJobTarget: target => target,
  // Only an SR target makes the composable refuse to open the drawer
  errorMessage: t('sr-is-unwritable'),
})

it('is restricted when the creation and the import of a VDI are restricted', () => {
  vdiCreateOrImport.setState({ isRestricted: true })

  expect(mountButton().getComponent(VtsActionButton).props('restricted')).toBe(true)
})
