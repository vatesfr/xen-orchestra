import VmEditButton from '@/modules/vm/components/actions/edit/VmEditButton.vue'
import { useVmEdit } from '@/modules/vm/composables/use-vm-edit.composable.ts'
import { createJobStub } from '@/test/create-job-result.ts'
import { createVm } from '@/test/create-vm.ts'
import { t } from '@/test/i18n.ts'
import { itRunsJobFromButton } from '@/test/job-button.ts'
import MenuItem from '@core/components/menu/MenuItem.vue'
import MenuTrigger from '@core/components/menu/MenuTrigger.vue'

const vmEdit = createJobStub(useVmEdit, result => ({
  editVm: result.run,
  canEditVm: result.canRun,
  isEditingVm: result.isRunning,
  isEditVmRestricted: result.isRestricted,
}))

const mountButton = itRunsJobFromButton(VmEditButton, {
  targetProp: 'vm',
  createTarget: createVm,
  getButton: wrapper => wrapper.getComponent(MenuTrigger),
  job: vmEdit,
  offer: { label: t('action:edit'), icon: 'action:edit' },
  toJobTarget: vm => vm,
})

it('is busy, not disabled, while the VM is being edited', () => {
  vmEdit.setState({ canRun: false, isRunning: true })

  const button = mountButton().getComponent(MenuTrigger)

  expect(button.props('busy')).toBe(true)
  expect(button.props('disabled')).toBe(false)
})

it('is restricted when the edition of the VM is restricted', () => {
  vmEdit.setState({ isRestricted: true })

  expect(mountButton().getComponent(MenuItem).props('restricted')).toBe(true)
})
