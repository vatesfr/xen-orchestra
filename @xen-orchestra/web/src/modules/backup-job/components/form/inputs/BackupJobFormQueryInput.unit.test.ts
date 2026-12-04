import BackupJobFormQueryInput from '@/modules/backup-job/components/form/inputs/BackupJobFormQueryInput.vue'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { mockOverlay, overlayMock } from '@/test/mock-overlay.ts'
import type { QueryBuilderGroup } from '@core/packages/query-builder/types.ts'
import VtsQueryBuilderButton from '@core/components/query-builder/VtsQueryBuilderButton.vue'
import { useQueryBuilderSchema } from '@core/packages/query-builder/schema/use-query-builder-schema.ts'
import { useStringSchema } from '@core/utils/query-builder/use-string-schema.ts'
import { getFirstFilter } from '@core-test/query-builder.ts'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { defineComponent, h, ref } from 'vue'

type QueryBuilderModalOptions = { events: { onCancel: () => void } }

mockOverlay()

beforeEach(() => {
  overlayMock.reset()
})

function mountQueryInput(initialFilter = '') {
  const filter = ref(initialFilter)

  const wrapper = mount(
    defineComponent(() => {
      const schema = useQueryBuilderSchema<{ name_label: string }>({
        '': useStringSchema('Any property'),
        name_label: useStringSchema('Name'),
      })

      return () =>
        h(BackupJobFormQueryInput, {
          label: 'Dynamic selection query',
          schema,
          modelValue: filter.value,
          'onUpdate:modelValue': (value: string) => (filter.value = value),
        })
    }),
    { global: createGlobalTestConfig() }
  )

  return { wrapper, filter }
}

function getInput(wrapper: VueWrapper) {
  return wrapper.get<HTMLInputElement>('.ui-input input')
}

async function openQueryBuilder(wrapper: VueWrapper) {
  await wrapper.getComponent(VtsQueryBuilderButton).get('button').trigger('click')

  const modal = overlayMock.getOverlay<QueryBuilderModalOptions>()
  const props: { modelValue: QueryBuilderGroup } = modal.open.mock.lastCall?.[0].props

  return { modal, rootGroup: props.modelValue }
}

it('shows the query of its model', () => {
  const { wrapper } = mountQueryInput('name_label:web')

  expect(getInput(wrapper).element.value).toBe('name_label:web')
})

it('keeps its model while the query is being typed', async () => {
  const { wrapper, filter } = mountQueryInput('name_label:web')

  await getInput(wrapper).setValue('name_label:db')

  expect(filter.value).toBe('name_label:web')
})

it('applies the typed query with the Enter key', async () => {
  const { wrapper, filter } = mountQueryInput()

  await getInput(wrapper).setValue('name_label:db')
  await getInput(wrapper).trigger('keydown', { key: 'Enter' })

  expect(filter.value).toBe('name_label:db')
})

it('clears the query', async () => {
  const { wrapper, filter } = mountQueryInput('name_label:web')

  await wrapper.get('.ui-input button').trigger('click')

  expect(filter.value).toBe('')
})

it('applies the query edited in the query builder once saved', async () => {
  const { wrapper, filter } = mountQueryInput('name_label:web')
  const { rootGroup } = await openQueryBuilder(wrapper)

  getFirstFilter(rootGroup).value = 'db'
  overlayMock.confirmOpened()

  expect(filter.value).toBe('name_label:db')
})

it('drops the edits of the query builder once cancelled', async () => {
  const { wrapper, filter } = mountQueryInput('name_label:web')
  const { modal, rootGroup } = await openQueryBuilder(wrapper)

  getFirstFilter(rootGroup).value = 'db'
  modal.events.onCancel()
  await flushPromises()

  expect(filter.value).toBe('name_label:web')
  expect((await openQueryBuilder(wrapper)).rootGroup.rawFilter).toBe('name_label:web')
})

it('shows the error', () => {
  const wrapper = mount(BackupJobFormQueryInput, {
    props: {
      label: 'Dynamic selection query',
      schema: {},
      modelValue: '',
      error: { content: 'Query is mandatory.', accent: 'danger' },
    },
    global: createGlobalTestConfig(),
  })

  expect(wrapper.findAll('.ui-info').map(message => message.text())).toEqual(['Query is mandatory.'])
})
