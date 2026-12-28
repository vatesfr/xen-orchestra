import VmEditDrawer from '@/modules/vm/components/drawer/VmEditDrawer.vue'
import FormTagSelect from '@/shared/components/form/FormTagSelect.vue'
import FormTextarea from '@/shared/components/form/FormTextarea.vue'
import FormTextInput from '@/shared/components/form/FormTextInput.vue'
import { createVm } from '@/test/create-vm.ts'
import { cancelDrawer, findDrawerButtonLabels, submitDrawer } from '@/test/drawer.ts'
import { getInputWrapper } from '@/test/find-input-labels.ts'
import { t } from '@/test/i18n.ts'
import { mockOverlay, overlayMock } from '@/test/mock-overlay.ts'
import { currentUserMock } from '@/test/mock-xo-current-user.ts'
import { mockXoVmCollection, vmCollectionMock } from '@/test/mock-xo-vm-collection.ts'
import { mountWithProps } from '@/test/mount-with-props.ts'
import { mockModule } from '@/test/spy-on-module.ts'
import VtsRequiredHint from '@core/components/required-hint/VtsRequiredHint.vue'
import { toDangerMessage } from '@core/utils/input-wrapper-message.util.ts'
import type { VueWrapper } from '@vue/test-utils'
import { computed } from 'vue'

mockXoVmCollection()
mockOverlay()

mockModule(import('@/modules/vdf/composables/vdf-availability.composable.ts'), () => ({
  useVdfAvailability: () => ({
    isVdfEnabled: computed(() => false),
    isVdfAvailabilityReady: computed(() => true),
    hasVdfAgent: () => false,
  }),
}))

beforeEach(() => {
  vmCollectionMock.reset()
  overlayMock.reset()
})

const VM = createVm({ name_label: 'web-01', name_description: 'Web frontend', tags: ['web', 'production'] })

function mountDrawer() {
  vmCollectionMock.vms.value = [VM, createVm({ tags: ['production', 'db'] })]

  return mountWithProps(VmEditDrawer, { vm: VM })
}

function getNameInput(wrapper: VueWrapper) {
  return getInputWrapper(wrapper, t('name')).get('input')
}

function getDescriptionInput(wrapper: VueWrapper) {
  return wrapper.get('textarea')
}

async function setTags(wrapper: VueWrapper, tags: string[]) {
  await wrapper.getComponent(FormTagSelect).vm.$emit('update:modelValue', tags)
}

it('is prefilled with the name and the description of the VM', () => {
  const wrapper = mountDrawer()

  expect(getNameInput(wrapper).element.value).toBe('web-01')
  expect(getDescriptionInput(wrapper).element.value).toBe('Web frontend')
})

describe('tags', () => {
  it('prefills the tags field with the tags of the VM, in alphabetical order', () => {
    expect(mountDrawer().getComponent(FormTagSelect).props('modelValue')).toEqual(['production', 'web'])
  })

  it('suggests the tags of all the VMs, with the number of VMs using each', () => {
    expect(mountDrawer().getComponent(FormTagSelect).props('suggestions')).toEqual([
      { tag: 'web', info: t('n-vms', 1) },
      { tag: 'production', info: t('n-vms', 2) },
      { tag: 'db', info: t('n-vms', 1) },
    ])
  })
})

describe('changed fields', () => {
  it('highlights the fields left with another value', async () => {
    const wrapper = mountDrawer()
    await getNameInput(wrapper).setValue('web-02')
    await getNameInput(wrapper).trigger('blur')
    await getDescriptionInput(wrapper).setValue('Nightly backups')
    await getDescriptionInput(wrapper).trigger('blur')
    await setTags(wrapper, ['db', 'production', 'web'])
    await wrapper.getComponent(FormTagSelect).vm.$emit('blur')

    expect(wrapper.getComponent(FormTextInput).props('edited')).toBe(true)
    expect(wrapper.getComponent(FormTextarea).props('edited')).toBe(true)
    expect(wrapper.getComponent(FormTagSelect).props('edited')).toBe(true)
  })
})

it('disables the fields the user is not allowed to edit, and tells why', () => {
  currentUserMock.setAdmin(false)
  const restriction = { disabledReason: t('permission-required') }

  const wrapper = mountDrawer()

  expect(wrapper.getComponent(FormTextInput).props()).toMatchObject({ disabled: true, ...restriction })
  expect(wrapper.getComponent(FormTextarea).props()).toMatchObject({ disabled: true, ...restriction })
  expect(wrapper.getComponent(FormTagSelect).props()).toMatchObject({ restricted: true, ...restriction })
})

it('tells which fields are required', () => {
  expect(mountDrawer().findComponent(VtsRequiredHint).exists()).toBe(true)
})

it('offers to save the changes', () => {
  expect(findDrawerButtonLabels(mountDrawer())).toContain(t('action:save'))
})

describe('confirm', () => {
  it('confirms with no change when nothing changed', async () => {
    const wrapper = mountDrawer()

    await submitDrawer(wrapper)

    expect(wrapper.emitted('confirm')).toEqual([[{}]])
  })

  it('confirms with the tags added and removed in the tags field', async () => {
    const wrapper = mountDrawer()
    await setTags(wrapper, ['production', 'db'])

    await submitDrawer(wrapper)

    expect(wrapper.emitted('confirm')).toEqual([[{ tagChanges: { added: ['db'], removed: ['web'] } }]])
  })

  it('only submits an edit involving firewall tags after confirmation', async () => {
    const wrapper = mountDrawer()
    const { open } = overlayMock.getOverlay()
    open.mockResolvedValueOnce({ event: 'onCancel' }).mockResolvedValueOnce({ event: 'onConfirm' })

    await setTags(wrapper, ['web', 'production', 'vdf:quarantine'])
    await submitDrawer(wrapper)
    expect(wrapper.emitted('confirm')).toBeUndefined()
    await submitDrawer(wrapper)
    expect(wrapper.emitted('confirm')).toEqual([[{ tagChanges: { added: ['vdf:quarantine'], removed: [] } }]])
  })

  it('confirms with the edited name and description', async () => {
    const wrapper = mountDrawer()
    await getNameInput(wrapper).setValue('web-02')
    await getDescriptionInput(wrapper).setValue('')

    await submitDrawer(wrapper)

    expect(wrapper.emitted('confirm')).toEqual([[{ nameLabel: 'web-02', nameDescription: '' }]])
  })

  it('does not confirm without a name', async () => {
    const wrapper = mountDrawer()
    await getNameInput(wrapper).setValue('')

    await submitDrawer(wrapper)

    expect(wrapper.emitted('confirm')).toBeUndefined()
    expect(getInputWrapper(wrapper, t('name')).props('message')).toEqual([toDangerMessage(t('name-required'))])
  })
})

it('cancels from the cancel button', async () => {
  const wrapper = mountDrawer()

  await cancelDrawer(wrapper)

  expect(wrapper.emitted('cancel')).toHaveLength(1)
})
