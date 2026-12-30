import NewVmEnvironmentStep from '@/modules/vm/components/new/steps/NewVmEnvironmentStep.vue'
import { createPrivilege } from '@/test/create-privilege.ts'
import { findRestrictedOptionLabels } from '@/test/find-restricted-option-labels.ts'
import { t } from '@/test/i18n.ts'
import { xoCollectionsMock } from '@/test/mock-xo-collections.ts'
import { currentUserMock } from '@/test/mock-xo-current-user.ts'
import {
  chooseNewVmTemplate,
  mockNewVmCollections,
  mountUnderNewVmForm,
  NEW_VM_DISK_TEMPLATE,
  NEW_VM_DISKLESS_TEMPLATE,
  NEW_VM_POOL,
  resetNewVmCollections,
  seedNewVmCollections,
} from '@/test/new-vm-fixtures.ts'
import VtsSelect from '@core/components/select/VtsSelect.vue'
import { toDangerMessage } from '@core/utils/input-wrapper-message.util.ts'
import { findAccentedInfos } from '@core-test/find-accented-labels.ts'
import { findInputLabels, getInputMessage, getInputWrapper } from '@core-test/find-input-labels.ts'
import { findShownSelections, openSelect } from '@core-test/select.ts'
import { flushPromises, type VueWrapper } from '@vue/test-utils'
import { defineComponent, h, nextTick, ref } from 'vue'

mockNewVmCollections()

beforeEach(() => {
  resetNewVmCollections()
})

function mountStep() {
  seedNewVmCollections()

  return mountUnderNewVmForm(NewVmEnvironmentStep)
}

async function leaveSelect(wrapper: VueWrapper, label: string) {
  await getInputWrapper(wrapper, label).get('input').trigger('focusout')
  await nextTick()
}

it('asks for the pool, then the template', () => {
  expect(findInputLabels(mountStep().wrapper)).toEqual([t('pool'), t('template')])
})

it('shows no error before the step is validated', () => {
  expect(findAccentedInfos(mountStep().wrapper)).toEqual([{ label: t('select-pool-first'), accent: 'locked' }])
})

it('tells that the pool and the template are required once the step is validated', async () => {
  const { wrapper, form } = mountStep()

  await form.validateStep('environment')
  await nextTick()

  expect(findAccentedInfos(wrapper)).toEqual([
    { label: t('form:error:required'), accent: 'danger' },
    { label: t('form:error:required'), accent: 'danger' },
    { label: t('select-pool-first'), accent: 'locked' },
  ])
})

it('tells that the pool is required once left without choosing one', async () => {
  const { wrapper } = mountStep()

  await leaveSelect(wrapper, t('pool'))

  expect(getInputMessage(wrapper, t('pool'))).toEqual(toDangerMessage(t('form:error:required')))
})

it('tells that the template is required once left without choosing one', async () => {
  const { wrapper, form } = mountStep()
  form.vmState.pool = NEW_VM_POOL
  await nextTick()

  await leaveSelect(wrapper, t('template'))

  expect(getInputMessage(wrapper, t('template'))).toEqual(toDangerMessage(t('form:error:required')))
})

it('shows no error once the pool and the template are chosen', async () => {
  const { wrapper, form } = mountStep()
  await form.validateStep('environment')

  await chooseNewVmTemplate(form)

  expect(findAccentedInfos(wrapper)).toEqual([])
})

it('shows the chosen pool and template', async () => {
  const { wrapper, form } = mountStep()

  await chooseNewVmTemplate(form)
  await flushPromises()

  expect(findShownSelections(wrapper)).toEqual([NEW_VM_POOL.name_label, NEW_VM_DISK_TEMPLATE.name_label])
})

it('shows the chosen pool and template again when coming back to the step after the collections were refreshed', async () => {
  seedNewVmCollections()

  const isStepShown = ref(true)
  const { wrapper, form } = mountUnderNewVmForm(
    defineComponent({ setup: () => () => (isStepShown.value ? h(NewVmEnvironmentStep) : null) })
  )

  await chooseNewVmTemplate(form)

  xoCollectionsMock.pools.value = xoCollectionsMock.pools.value.map(pool => ({ ...pool }))
  xoCollectionsMock.templates.value = xoCollectionsMock.templates.value.map(template => ({ ...template }))
  isStepShown.value = false
  await flushPromises()
  isStepShown.value = true
  await flushPromises()

  expect(findShownSelections(wrapper)).toEqual([NEW_VM_POOL.name_label, NEW_VM_DISK_TEMPLATE.name_label])
})

it('restricts the pools the user cannot create a VM on', async () => {
  currentUserMock.logInUser([
    createPrivilege({ resource: 'pool', action: 'create:vm', selector: `id:${NEW_VM_POOL.id}` }),
  ])
  const { wrapper } = mountStep()

  const [poolSelect] = wrapper.findAllComponents(VtsSelect)
  await openSelect(poolSelect)

  expect(findRestrictedOptionLabels(wrapper)).toEqual(['Other pool'])
})

it('restricts the templates the user cannot instantiate', async () => {
  currentUserMock.logInUser([
    createPrivilege({
      resource: 'vm-template',
      action: 'instantiate',
      selector: `id:${NEW_VM_DISKLESS_TEMPLATE.id}`,
    }),
  ])
  const { wrapper, form } = mountStep()
  form.vmState.pool = NEW_VM_POOL
  await nextTick()

  const [, templateSelect] = wrapper.findAllComponents(VtsSelect)
  await openSelect(templateSelect)

  expect(findRestrictedOptionLabels(wrapper)).toEqual([NEW_VM_DISK_TEMPLATE.name_label])
})
