import VdiCreateOrImportButton from '@/modules/vdi/components/actions/create-or-import/VdiCreateOrImportButton.vue'
import { useVdiCreateOrImport } from '@/modules/vdi/composables/use-vdi-create-or-import.composable.ts'
import type { VdiFormTarget } from '@/modules/vdi/utils/vdi-form-target.util.ts'
import { createJobStub, toJobComposableResult } from '@/test/create-job-result.ts'
import { findTooltipContent } from '@/test/find-tooltip-content.ts'
import { t } from '@/test/i18n.ts'
import { itRunsJobFromButton } from '@/test/job-button.ts'
import { VDI_FORM_SR_TARGET, VDI_FORM_VM } from '@/test/vdi-form-fixtures.ts'
import MenuItem from '@core/components/menu/MenuItem.vue'
import MenuTrigger from '@core/components/menu/MenuTrigger.vue'

// The composable runs the creation job, which calls the REST API
const vdiCreateOrImport = createJobStub(useVdiCreateOrImport, result =>
  toJobComposableResult(result, 'openCreateOrImportDrawer', 'isCreatingVdi')
)

const mountMenuItem = itRunsJobFromButton<VdiFormTarget>(VdiCreateOrImportButton, {
  targetProp: 'target',
  createTarget: () => ({ vm: VDI_FORM_VM }),
  getButton: wrapper => wrapper.getComponent(MenuTrigger),
  job: vdiCreateOrImport,
  offer: { label: t('action:create-or-import-new-vdi'), icon: 'fa:plus' },
  // The composable receives the target as a getter
  toJobTarget: target => target,
})

// Only an SR target makes the composable refuse to open the drawer
it('is disabled with the reason when the drawer cannot open', async () => {
  vdiCreateOrImport.setState({ canRun: false, errorMessage: t('sr-is-unwritable') })

  const menuItem = mountMenuItem(VDI_FORM_SR_TARGET).getComponent(MenuItem)

  expect(menuItem.props('disabled')).toBe(true)
  expect(await findTooltipContent(menuItem.element)).toBe(t('sr-is-unwritable'))
})

// The tooltip directive shows nothing for a falsy content
it('is enabled without tooltip when the drawer can open', async () => {
  const menuItem = mountMenuItem(VDI_FORM_SR_TARGET).getComponent(MenuItem)

  expect(menuItem.props('disabled')).toBe(false)
  expect(await findTooltipContent(menuItem.element)).toBeFalsy()
})
