import VifEditButton from '@/modules/vif/components/actions/edit/VifEditButton.vue'
import { useVifEdit } from '@/modules/vif/composables/use-vif-edit.composable.ts'
import { createJobStub, toJobComposableResult } from '@/test/create-job-result.ts'
import { createVif } from '@/test/create-vif.ts'
import { t } from '@/test/i18n.ts'
import { itRunsJobFromButton } from '@/test/job-button.ts'
import VtsActionButton from '@core/components/action-button/VtsActionButton.vue'

const vifEdit = createJobStub(useVifEdit, result => toJobComposableResult(result, 'editVif', 'isEditingVif'))

const mountButton = itRunsJobFromButton(VifEditButton, {
  targetProp: 'vif',
  createTarget: createVif,
  job: vifEdit,
  offer: { label: t('action:edit'), icon: 'action:edit' },
  toJobTarget: vif => vif,
  errorMessage: t('job:edit:in-progress'),
})

it('is restricted when the edition of the VIF is restricted', () => {
  vifEdit.setState({ isRestricted: true })

  expect(mountButton().getComponent(VtsActionButton).props('restricted')).toBe(true)
})
