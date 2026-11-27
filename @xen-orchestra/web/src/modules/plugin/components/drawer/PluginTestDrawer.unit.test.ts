import PluginTestDrawer from '@/modules/plugin/components/drawer/PluginTestDrawer.vue'
import JsonSchemaField from '@/modules/plugin/components/json-schema-form/JsonSchemaField.vue'
import type { FrontXoPlugin } from '@/modules/plugin/remote-resources/use-xo-plugin-collection.ts'
import type { JsonSchema } from '@/modules/plugin/utils/json-schema.util.ts'
import { createPlugin } from '@/test/create-plugin.ts'
import { t } from '@/test/i18n.ts'
import { mountWithProps } from '@/test/mount-with-props.ts'
import VtsFormErrorSummary from '@core/components/form-error-summary/VtsFormErrorSummary.vue'
import { findDrawerButtonLabels, itCancelsFromCancelButton, itConfirms } from '@core-test/drawer.ts'
import { findInfoLabels } from '@core-test/find-accented-labels.ts'
import { submitForm } from '@core-test/submit-form.ts'

const TEST_SCHEMA = {
  type: 'object',
  properties: { to: { type: 'string', default: 'admin@example.org' } },
} satisfies JsonSchema

const REQUIRED_TEST_SCHEMA = {
  type: 'object',
  properties: { to: { type: 'string' } },
  required: ['to'],
} satisfies JsonSchema

function mountDrawer(plugin: FrontXoPlugin = createPlugin({ testable: true, testSchema: TEST_SCHEMA })) {
  return mountWithProps(PluginTestDrawer, { plugin }, { attachTo: document.body })
}

it('explains what the test does', () => {
  expect(findInfoLabels(mountDrawer())).toEqual([t('plugin:test-info')])
})

it('displays a required form for the data of the test', () => {
  expect(mountDrawer().getComponent(JsonSchemaField).props()).toMatchObject({
    schema: TEST_SCHEMA,
    modelValue: { to: 'admin@example.org' },
    label: t('test-data'),
    required: true,
  })
})

it('displays no form when the test needs no data', () => {
  const wrapper = mountDrawer(createPlugin({ testable: true, testSchema: undefined }))

  expect(wrapper.findComponent(JsonSchemaField).exists()).toBe(false)
})

it('offers to cancel or to test', () => {
  expect(findDrawerButtonLabels(mountDrawer())).toEqual([t('cancel'), t('action:test')])
})

itCancelsFromCancelButton(mountDrawer)

itConfirms('confirms with the data of the form when it is submitted', mountDrawer, { to: 'admin@example.org' })

itConfirms(
  'confirms without data when the test needs none',
  () => mountDrawer(createPlugin({ testable: true, testSchema: undefined })),
  undefined
)

it('lists the missing fields instead of confirming', async () => {
  const wrapper = mountDrawer(createPlugin({ testable: true, testSchema: REQUIRED_TEST_SCHEMA }))

  await submitForm(wrapper)

  expect(wrapper.emitted('confirm')).toBeUndefined()
  expect(wrapper.getComponent(VtsFormErrorSummary).props('errors')).toHaveLength(1)
})
