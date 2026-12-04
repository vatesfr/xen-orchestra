import VmEditDrawer from '@/modules/vm/components/drawer/VmEditDrawer.vue'
import { createVm } from '@/test/create-vm.ts'
import { cancelDrawer, findDrawerButtonLabels, submitDrawer } from '@/test/drawer.ts'
import { getInputWrapper } from '@/test/find-input-labels.ts'
import { dangerMessage } from '@/test/form-messages.ts'
import { t } from '@/test/i18n.ts'
import { mountWithProps } from '@/test/mount-with-props.ts'
import type { VueWrapper } from '@vue/test-utils'

const VM = createVm({ name_label: 'web-01', name_description: 'Web frontend', tags: ['production', 'web'] })

function mountDrawer() {
  return mountWithProps(VmEditDrawer, { vm: VM })
}

function getNameInput(wrapper: VueWrapper) {
  return getInputWrapper(wrapper, t('name')).get('input')
}

// The description is the only textarea of the drawer, which has no input wrapper
function getDescriptionInput(wrapper: VueWrapper) {
  return wrapper.get('textarea')
}

it('is prefilled with the name and the description of the VM', () => {
  const wrapper = mountDrawer()

  expect(getNameInput(wrapper).element.value).toBe('web-01')
  expect(getDescriptionInput(wrapper).element.value).toBe('Web frontend')
})

it('offers to save the changes', () => {
  expect(findDrawerButtonLabels(mountDrawer())).toContain(t('action:save'))
})

describe('confirm', () => {
  it('confirms with the values of the VM when nothing changed', async () => {
    const wrapper = mountDrawer()

    await submitDrawer(wrapper)

    expect(wrapper.emitted('confirm')).toEqual([
      [{ nameLabel: 'web-01', nameDescription: 'Web frontend', tags: ['production', 'web'] }],
    ])
  })

  it('confirms with the edited name and description', async () => {
    const wrapper = mountDrawer()
    await getNameInput(wrapper).setValue('web-02')
    await getDescriptionInput(wrapper).setValue('')

    await submitDrawer(wrapper)

    expect(wrapper.emitted('confirm')).toEqual([
      [{ nameLabel: 'web-02', nameDescription: '', tags: ['production', 'web'] }],
    ])
  })

  it('does not confirm without a name', async () => {
    const wrapper = mountDrawer()
    await getNameInput(wrapper).setValue('')

    await submitDrawer(wrapper)

    expect(wrapper.emitted('confirm')).toBeUndefined()
    expect(getInputWrapper(wrapper, t('name')).props('message')).toEqual([dangerMessage(t('name-required'))])
  })
})

it('cancels from the cancel button', async () => {
  const wrapper = mountDrawer()

  await cancelDrawer(wrapper)

  expect(wrapper.emitted('cancel')).toHaveLength(1)
})
