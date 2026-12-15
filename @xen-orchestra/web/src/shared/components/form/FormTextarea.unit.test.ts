import FormTextarea from '@/shared/components/form/FormTextarea.vue'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import UiTextarea from '@core/components/ui/text-area/UiTextarea.vue'
import { setFieldValue } from '@core-test/field-events.ts'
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

it('trims the typed value', async () => {
  expect(await setFieldValue(mountTextarea(), 'textarea', '  Nightly backups  ')).toEqual([['Nightly backups']])
})
