import FormTextarea from '@/shared/components/form/FormTextarea.vue'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import UiTextarea from '@core/components/ui/text-area/UiTextarea.vue'
import { setFieldValue } from '@core-test/field-events.ts'
import { readForwardedFlag } from '@core-test/read-forwarded-flag.ts'
import { mount } from '@vue/test-utils'

type TextareaProps = InstanceType<typeof FormTextarea>['$props']

function mountTextarea(props: Partial<TextareaProps> = {}) {
  return mount(FormTextarea, {
    props: { label: 'Description', modelValue: 'Web frontend', ...props },
    global: createGlobalTestConfig(),
  })
}

it('renders its label', () => {
  expect(mountTextarea().getComponent(UiTextarea).text()).toBe('Description')
})

it.each([
  { edited: true, accent: 'success' },
  { edited: false, accent: 'neutral' },
])('gives the textarea the $accent accent when edited is $edited', ({ edited, accent }) => {
  expect(mountTextarea({ edited }).getComponent(UiTextarea).props('accent')).toBe(accent)
})

it('forwards disabled to the textarea when asked to', () => {
  expect(readForwardedFlag(mountTextarea, UiTextarea, 'disabled')).toEqual([true, false])
})

it('gives the textarea the reason it is disabled for', () => {
  const textarea = mountTextarea({ disabled: true, disabledReason: 'Permission required' }).getComponent(UiTextarea)

  expect(textarea.props('disabledReason')).toBe('Permission required')
})

it('trims the typed value', async () => {
  expect(await setFieldValue(mountTextarea(), 'textarea', '  Nightly backups  ')).toEqual([['Nightly backups']])
})
