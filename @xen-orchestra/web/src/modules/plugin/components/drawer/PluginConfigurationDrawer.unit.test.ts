import PluginConfigurationDrawer from '@/modules/plugin/components/drawer/PluginConfigurationDrawer.vue'
import JsonSchemaField from '@/modules/plugin/components/json-schema-form/JsonSchemaField.vue'
import type { FrontXoPlugin } from '@/modules/plugin/remote-resources/use-xo-plugin-collection.ts'
import type { JsonSchema } from '@/modules/plugin/utils/json-schema.util.ts'
import { createPlugin } from '@/test/create-plugin.ts'
import { t } from '@/test/i18n.ts'
import { mountWithProps } from '@/test/mount-with-props.ts'
import VtsFormErrorSummary from '@core/components/form-error-summary/VtsFormErrorSummary.vue'
import { findDrawerButtonLabels, itCancelsFromCancelButton, itConfirms } from '@core-test/drawer.ts'
import { getButton } from '@core-test/get-button.ts'
import { chooseSelectOption } from '@core-test/select.ts'
import { submitForm } from '@core-test/submit-form.ts'

const SCHEMA = {
  type: 'object',
  properties: {
    from: { type: 'object', properties: { address: { type: 'string' } }, required: ['address'] },
    transport: { type: 'object', properties: { host: { type: 'string' } }, required: ['host'] },
  },
  required: ['from', 'transport'],
} satisfies JsonSchema

const SAVED_CONFIGURATION = { from: { address: 'xo@example.org' }, transport: { host: 'smtp.example.org' } }

const EDITED_CONFIGURATION = { from: { address: 'xo@example.org' }, transport: { host: 'smtp.example.com' } }

const GMAIL_PRESET = { from: { address: 'xo@gmail.com' }, transport: { host: 'smtp.gmail.com' } }

const configuredPlugin = createPlugin({ configurationSchema: SCHEMA, configuration: SAVED_CONFIGURATION })

function mountDrawer(plugin: FrontXoPlugin = configuredPlugin) {
  return mountWithProps(PluginConfigurationDrawer, { plugin }, { attachTo: document.body })
}

async function mountEditedDrawer() {
  const wrapper = mountDrawer()
  await wrapper.getComponent(JsonSchemaField).setValue(EDITED_CONFIGURATION)

  return wrapper
}

it('edits the saved configuration in a required form', () => {
  expect(mountDrawer().getComponent(JsonSchemaField).props()).toMatchObject({
    schema: SCHEMA,
    modelValue: SAVED_CONFIGURATION,
    label: t('configuration'),
    required: true,
  })
})

it('offers the presets of the plugin', () => {
  const wrapper = mountDrawer(createPlugin({ ...configuredPlugin, configurationPresets: { gmail: GMAIL_PRESET } }))

  expect(wrapper.text()).toContain(t('plugin:configuration-presets'))
  expect(wrapper.text()).toContain(t('action:apply'))
})

it('fills the form with the applied preset', async () => {
  const wrapper = mountDrawer(createPlugin({ ...configuredPlugin, configurationPresets: { gmail: GMAIL_PRESET } }))

  await chooseSelectOption(wrapper, 'gmail')
  await getButton(wrapper, t('action:apply')).trigger('click')

  expect(wrapper.getComponent(JsonSchemaField).props('modelValue')).toEqual(GMAIL_PRESET)
})

it('offers no preset for a plugin without presets', () => {
  const wrapper = mountDrawer()

  expect(wrapper.text()).not.toContain(t('plugin:configuration-presets'))
  expect(wrapper.text()).not.toContain(t('action:apply'))
})

it('offers to cancel or to save', () => {
  expect(findDrawerButtonLabels(mountDrawer())).toEqual([t('cancel'), t('action:save')])
})

itCancelsFromCancelButton(mountDrawer)

itConfirms('confirms with the edited configuration when it is submitted', mountEditedDrawer, EDITED_CONFIGURATION)

it('lists the missing fields instead of confirming', async () => {
  const wrapper = mountDrawer(createPlugin({ configurationSchema: SCHEMA, configuration: undefined }))

  await submitForm(wrapper)

  expect(wrapper.emitted('confirm')).toBeUndefined()
  expect(wrapper.getComponent(VtsFormErrorSummary).props('errors')).toHaveLength(2)
})
