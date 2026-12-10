import VmSnapshotRevertModal from '@/modules/snapshot/components/modal/VmSnapshotRevertModal.vue'
import { getCheckbox } from '@/test/get-checkbox.ts'
import { t } from '@/test/i18n.ts'
import { mountWithProps } from '@/test/mount-with-props.ts'
import UiCheckbox from '@core/components/ui/checkbox/UiCheckbox.vue'
import type { VueWrapper } from '@vue/test-utils'

function mountModal(isSnapshotBeforeRestricted: boolean) {
  return mountWithProps(VmSnapshotRevertModal, { isSnapshotBeforeRestricted })
}

function getSnapshotBeforeCheckbox(wrapper: VueWrapper) {
  return getCheckbox(wrapper, t('snapshot-revert-snapshot-before'))
}

async function confirmModal(wrapper: VueWrapper) {
  await wrapper.get('form').trigger('submit')
}

describe('when the snapshot before the revert is allowed', () => {
  it('checks it by default', () => {
    const checkbox = getSnapshotBeforeCheckbox(mountModal(false))

    expect(checkbox.element.checked).toBe(true)
    expect(checkbox.element.disabled).toBe(false)
  })

  it('confirms with the snapshot before the revert', async () => {
    const wrapper = mountModal(false)

    await confirmModal(wrapper)

    expect(wrapper.emitted('confirm')).toEqual([[true]])
  })

  it('confirms without it once unchecked', async () => {
    const wrapper = mountModal(false)
    await getSnapshotBeforeCheckbox(wrapper).setValue(false)

    await confirmModal(wrapper)

    expect(wrapper.emitted('confirm')).toEqual([[false]])
  })
})

describe('when the snapshot before the revert is restricted', () => {
  it('unchecks and disables it, and tells why', () => {
    const wrapper = mountModal(true)
    const checkbox = getSnapshotBeforeCheckbox(wrapper)

    expect(checkbox.element.checked).toBe(false)
    expect(checkbox.element.disabled).toBe(true)
    expect(wrapper.getComponent(UiCheckbox).props('disabledReason')).toBe(t('permission-required'))
  })

  it('confirms without the snapshot before the revert', async () => {
    const wrapper = mountModal(true)

    await confirmModal(wrapper)

    expect(wrapper.emitted('confirm')).toEqual([[false]])
  })
})
