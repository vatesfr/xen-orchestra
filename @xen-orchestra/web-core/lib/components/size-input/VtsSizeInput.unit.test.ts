import VtsSelect from '@core/components/select/VtsSelect.vue'
import VtsSizeInput from '@core/components/size-input/VtsSizeInput.vue'
import UiInput from '@core/components/ui/input/UiInput.vue'
import type { SizeUnits } from '@core/utils/size.util.ts'
import { GIB, MIB, TIB } from '@core-test/byte-sizes.ts'
import { createGlobalTestConfig } from '@core-test/create-global-test-config.ts'
import { setFieldValue } from '@core-test/field-events.ts'
import { findAccentedInfos } from '@core-test/find-accented-labels.ts'
import { t } from '@core-test/i18n.ts'
import { readForwardedFlag } from '@core-test/read-forwarded-flag.ts'
import { chooseSelectOption, findSelectOptionLabels, findShownSelections, openSelect } from '@core-test/select.ts'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'

type SizeInputProps = InstanceType<typeof VtsSizeInput>['$props']

const NUMBER_INPUT = 'input[type="number"]'

// The parent updates the model on each emit, as `v-model` does, so the component sees its own echo
function mountSizeInput(props: Partial<SizeInputProps> = {}) {
  const wrapper: VueWrapper = mount(VtsSizeInput, {
    global: createGlobalTestConfig(),
    props: {
      label: 'Size',
      'onUpdate:modelValue': (modelValue: number | undefined) => wrapper.setProps({ modelValue }),
      ...props,
    },
    attachTo: document.body,
  })

  return wrapper
}

// The number field and the unit, as the user reads them
function readSize(wrapper: VueWrapper) {
  return {
    value: wrapper.get<HTMLInputElement>(NUMBER_INPUT).element.value,
    units: findShownSelections(wrapper),
  }
}

describe('VtsSizeInput', () => {
  it('rejects an empty unit list at compile time', () => {
    // @ts-expect-error A size needs a unit to be shown in
    assertType<SizeInputProps>({ label: 'Size', units: [] })
  })

  it('shows the model in the unit that fits best', () => {
    expect(readSize(mountSizeInput({ modelValue: 1.5 * GIB }))).toEqual({ value: '1.5', units: [t('bytes:gi')] })
  })

  it.each([
    { label: 'GiB', units: undefined, expected: [t('bytes:gi')] },
    { label: 'the first unit without GiB', units: ['TiB', 'MiB'] as SizeUnits, expected: [t('bytes:ti')] },
  ])('shows an empty field with $label preselected without model', ({ units, expected }) => {
    expect(readSize(mountSizeInput({ units }))).toEqual({ value: '', units: expected })
  })

  it('lists the units as options', async () => {
    const wrapper = mountSizeInput({ units: ['MiB', 'GiB'] })

    await openSelect(wrapper)

    expect(findSelectOptionLabels(wrapper)).toEqual([t('bytes:mi'), t('bytes:gi')])
  })

  it('emits the typed value in bytes', async () => {
    expect(await setFieldValue(mountSizeInput(), NUMBER_INPUT, '2')).toEqual([[2 * GIB]])
  })

  it('emits undefined once the field is cleared', async () => {
    const wrapper = mountSizeInput({ modelValue: GIB })

    expect(await setFieldValue(wrapper, NUMBER_INPUT, '')).toEqual([[undefined]])
    expect(readSize(wrapper)).toEqual({ value: '', units: [t('bytes:gi')] })
  })

  it('keeps the number and emits new bytes when the unit changes', async () => {
    const wrapper = mountSizeInput({ modelValue: 1.5 * GIB })

    await chooseSelectOption(wrapper, t('bytes:mi'))

    expect(wrapper.emitted('update:modelValue')).toEqual([[1.5 * MIB]])
    expect(readSize(wrapper)).toEqual({ value: '1.5', units: [t('bytes:mi')] })
  })

  it('keeps what the user typed instead of the best fit', async () => {
    const wrapper = mountSizeInput()

    await chooseSelectOption(wrapper, t('bytes:mi'))
    await setFieldValue(wrapper, NUMBER_INPUT, '1536')

    expect(wrapper.emitted('update:modelValue')?.at(-1)).toEqual([1.5 * GIB])
    expect(readSize(wrapper)).toEqual({ value: '1536', units: [t('bytes:mi')] })
  })

  it.each([
    { label: 'a new size', modelValue: 2 * TIB, expected: { value: '2', units: [t('bytes:ti')] } },
    { label: 'no size', modelValue: undefined, expected: { value: '', units: [t('bytes:gi')] } },
  ])('shows $label set by the parent', async ({ modelValue, expected }) => {
    const wrapper = mountSizeInput({ modelValue: 1.5 * GIB })

    await wrapper.setProps({ modelValue })

    expect(readSize(wrapper)).toEqual(expected)
  })

  // Shown as 1.23 TiB: emitting the shown value would round the size away
  const UNROUNDED_SIZE = 1.23456 * TIB

  it.each([
    { label: 'at mount', mountWithSize: () => mountSizeInput({ modelValue: UNROUNDED_SIZE }) },
    {
      label: 'when the parent sets it',
      mountWithSize: async () => {
        const wrapper = mountSizeInput({ modelValue: GIB })
        await wrapper.setProps({ modelValue: UNROUNDED_SIZE })

        return wrapper
      },
    },
  ])('emits nothing when it shows a size in another unit $label', async ({ mountWithSize }) => {
    const wrapper = await mountWithSize()
    await flushPromises()

    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
    expect(readSize(wrapper)).toEqual({ value: '1.23', units: [t('bytes:ti')] })
  })

  it('shows the size the parent sets back after the user typed it', async () => {
    const wrapper = mountSizeInput()

    await setFieldValue(wrapper, NUMBER_INPUT, '2')
    await wrapper.setProps({ modelValue: GIB })
    await wrapper.setProps({ modelValue: 2 * GIB })

    expect(readSize(wrapper)).toEqual({ value: '2', units: [t('bytes:gi')] })
  })

  it('shows the model again in an allowed unit when the selected one is removed', async () => {
    const wrapper = mountSizeInput({ modelValue: 1.5 * GIB })

    await wrapper.setProps({ units: ['MiB', 'TiB'] })

    expect(readSize(wrapper)).toEqual({ value: '1536', units: [t('bytes:mi')] })
  })

  it('shows a single unit as a suffix instead of a select', async () => {
    const wrapper = mountSizeInput({ units: ['GiB'] })

    expect(wrapper.findComponent(VtsSelect).exists()).toBe(false)
    expect(wrapper.getComponent(UiInput).props('suffix')).toBe(t('bytes:gi'))
    expect(await setFieldValue(wrapper, NUMBER_INPUT, '2')).toEqual([[2 * GIB]])
  })

  it('lists the info, warning and error messages by rank', () => {
    const wrapper = mountSizeInput({
      info: 'Info',
      warning: { content: 'Warning', accent: 'warning' },
      error: { content: 'Error', accent: 'danger' },
    })

    expect(findAccentedInfos(wrapper)).toEqual([
      { label: 'Info', accent: 'info' },
      { label: 'Warning', accent: 'warning' },
      { label: 'Error', accent: 'danger' },
    ])
  })

  it.each([
    { props: { warning: { content: 'Warning', accent: 'warning' } }, accent: 'warning' },
    { props: { error: { content: 'Error', accent: 'danger' } }, accent: 'danger' },
  ] as const)('gives the $accent accent to the number field only', ({ props, accent }) => {
    const wrapper = mountSizeInput(props)

    expect(wrapper.getComponent(UiInput).classes()).toContain(`accent--${accent}`)
    expect(wrapper.getComponent(VtsSelect).getComponent(UiInput).classes()).toContain('accent--neutral')
  })

  it.each(['required', 'disabled'] as const)('forwards the %s state to the number field', state => {
    expect(readForwardedFlag<SizeInputProps>(mountSizeInput, UiInput, state)).toEqual([true, false])
  })

  it('disables the unit select and shows the disabled reason', () => {
    const wrapper = mountSizeInput({ disabled: true, disabledReason: 'Locked' })

    expect(wrapper.getComponent(VtsSelect).getComponent(UiInput).props('disabled')).toBe(true)
    expect(findAccentedInfos(wrapper)).toEqual([{ label: 'Locked', accent: 'locked' }])
  })
})
