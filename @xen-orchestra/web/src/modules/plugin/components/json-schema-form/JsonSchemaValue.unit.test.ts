import JsonSchemaValue from '@/modules/plugin/components/json-schema-form/JsonSchemaValue.vue'
import { useXoObjectOptions } from '@/modules/plugin/composables/use-xo-object-options.composable.ts'
import type { JsonSchema } from '@/modules/plugin/utils/json-schema.util.ts'
import { PLUGIN_CONFIGURATION } from '@/test/create-plugin.ts'
import { createTestRouter } from '@/test/create-test-router.ts'
import { findLabelledValues, findTags } from '@/test/find-rendered-values.ts'
import { findCardSubtitles } from '@/test/find-titles.ts'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { t } from '@/test/i18n.ts'
import { mockedExport } from '@/test/spy-on-module.ts'
import { findLink } from '@core-test/find-links.ts'
import { findStatuses } from '@core-test/find-statuses.ts'
import { mount } from '@vue/test-utils'
import { computed, toValue } from 'vue'

// The options come from the XO object collections, which subscribe to server events
const objectOptions = mockedExport(useXoObjectOptions)

beforeEach(() => {
  objectOptions.mockImplementation(rawType => ({
    options: computed(() => [{ value: `${toValue(rawType)}-1`, label: `Main ${toValue(rawType)}` }]),
    isReady: computed(() => true),
    hasError: computed(() => false),
  }))
})

function mountValue(properties: Record<string, JsonSchema>, value: unknown) {
  return mount(JsonSchemaValue, {
    props: { schema: { type: 'object', properties }, value },
    global: createGlobalTestConfig({ router: createTestRouter() }),
  })
}

it('shows each property of the schema with its value', () => {
  const wrapper = mountValue(
    { host: { type: 'string', title: 'Host' }, port: { type: 'integer', title: 'Port' } },
    PLUGIN_CONFIGURATION
  )

  expect(findLabelledValues(wrapper)).toEqual({ Host: PLUGIN_CONFIGURATION.host, Port: '' })
})

it('titles a nested section with the labels of its parents', () => {
  const wrapper = mountValue(
    {
      transport: {
        type: 'object',
        title: 'Transport',
        properties: { auth: { type: 'object', title: 'Auth', properties: { user: { type: 'string' } } } },
      },
    },
    { transport: { auth: { user: 'xo' } } }
  )

  expect(findCardSubtitles(wrapper)).toEqual([t('json-schema:nested-label', { parent: 'Transport', label: 'Auth' })])
})

it('hides the value of a secret', () => {
  const wrapper = mountValue({ password: { type: 'string', title: 'Password' } }, { password: 'hunter2' })

  expect(findLabelledValues(wrapper).Password).toBe('••••••••')
})

it('shows a boolean as a status', () => {
  const wrapper = mountValue({ secure: { type: 'boolean' } }, { secure: true })

  expect(findStatuses(wrapper)).toEqual([true])
})

it.each([
  { type: 'host', href: '/host/host-1/dashboard' },
  { type: 'pool', href: '/pool/pool-1/dashboard' },
  { type: 'sr', href: '/sr/sr-1/general' },
  { type: 'vm', href: '/vm/vm-1/dashboard' },
])('links a $type to its page, by its name', ({ type, href }) => {
  expect(findLink(mountValue({ object: { type: 'string', $type: type } }, { object: `${type}-1` }))).toEqual({
    text: `Main ${type}`,
    href,
    icon: `object:${type}`,
  })
})

it('shows the ID of an unknown XO object', () => {
  const wrapper = mountValue({ vm: { type: 'string', $type: 'VM' } }, { vm: 'vm-2' })

  expect(findLink(wrapper)?.text).toBe('vm-2')
})

it('shows the items of an array one per line', () => {
  const wrapper = mountValue(
    { uris: { type: 'array', title: 'URIs', items: { type: 'string' } } },
    { uris: ['ldap://a.example.org', 'ldap://b.example.org'] }
  )

  expect(wrapper.findAll('.list > span').map(item => item.text())).toEqual([
    'ldap://a.example.org',
    'ldap://b.example.org',
  ])
})

it('shows tags as tags', () => {
  const wrapper = mountValue({ tags: { type: 'array', items: { type: 'string', $type: 'Tag' } } }, { tags: ['prod'] })

  expect(findTags(wrapper)).toEqual(['prod'])
  expect(findLink(wrapper)).toBeUndefined()
})
