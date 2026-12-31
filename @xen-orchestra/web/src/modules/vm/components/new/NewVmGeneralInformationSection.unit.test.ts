import NewVmGeneralInformationSection from '@/modules/vm/components/new/NewVmGeneralInformationSection.vue'
import { createPrivilege } from '@/test/create-privilege.ts'
import { findRestrictedOptionLabels } from '@/test/find-restricted-option-labels.ts'
import { t } from '@/test/i18n.ts'
import { currentUserMock } from '@/test/mock-xo-current-user.ts'
import {
  chooseNewVmTemplate,
  mockNewVmCollections,
  mountUnderNewVmForm,
  NEW_VM_HOST,
  resetNewVmCollections,
  seedNewVmCollections,
} from '@/test/new-vm-fixtures.ts'
import VtsSelect from '@core/components/select/VtsSelect.vue'
import { toDangerMessage } from '@core/utils/input-wrapper-message.util.ts'
import { setInputValue } from '@core-test/field-events.ts'
import { getInputMessage } from '@core-test/find-input-labels.ts'
import { openSelect } from '@core-test/select.ts'

mockNewVmCollections()

beforeEach(() => {
  resetNewVmCollections()
})

async function openAffinityHostSelect() {
  seedNewVmCollections()

  const { wrapper, form } = mountUnderNewVmForm(NewVmGeneralInformationSection)

  await chooseNewVmTemplate(form)

  const [, affinityHostSelect] = wrapper.findAllComponents(VtsSelect)

  await openSelect(affinityHostSelect)

  return wrapper
}

it('tells that the name is required once left empty', async () => {
  const { wrapper } = mountUnderNewVmForm(NewVmGeneralInformationSection)

  await setInputValue(wrapper, t('new-vm:name'), '')

  expect(getInputMessage(wrapper, t('new-vm:name'))).toEqual(toDangerMessage(t('form:error:required')))
})

describe('affinity host', () => {
  it('restricts the hosts the user cannot run a VM on', async () => {
    currentUserMock.logInUser()

    const wrapper = await openAffinityHostSelect()

    expect(findRestrictedOptionLabels(wrapper)).toEqual([NEW_VM_HOST.name_label])
  })

  it('restricts no host the user can run a VM on', async () => {
    currentUserMock.logInUser([createPrivilege({ resource: 'host', action: 'allow-vm' })])

    const wrapper = await openAffinityHostSelect()

    expect(findRestrictedOptionLabels(wrapper)).toEqual([])
  })
})
