import V2vLaunchOptionSelect from '@/modules/v2v/components/review/V2vLaunchOptionSelect.vue'
import { t } from '@/test/i18n.ts'
import { mountSettled } from '@/test/mount-with-props.ts'
import { chooseSelectOption, findShownSelections } from '@core-test/select.ts'

// What the select offers and shows belongs to useV2vLaunchOptionSelect: here only the wiring matters
function mountSelect(modelValue: boolean | undefined, defaultValue = true) {
  return mountSettled(V2vLaunchOptionSelect, { modelValue, defaultValue, 'onUpdate:modelValue': () => {} })
}

it('follows the default value it is given', async () => {
  const wrapper = await mountSelect(undefined)

  await wrapper.setProps({ defaultValue: false })

  expect(findShownSelections(wrapper)).toEqual([t('default-value', { value: t('option-off') })])
})

it('emits the value picked', async () => {
  const wrapper = await mountSelect(undefined)

  await chooseSelectOption(wrapper, t('option-off'))

  expect(wrapper.emitted('update:modelValue')).toEqual([[false]])
})
