import VtsOverlayList from '@core/components/overlay/VtsOverlayList.vue'
import VtsQueryBuilder from '@core/components/query-builder/VtsQueryBuilder.vue'
import VtsQueryBuilderButton from '@core/components/query-builder/VtsQueryBuilderButton.vue'
import VtsQueryBuilderModal from '@core/components/query-builder/VtsQueryBuilderModal.vue'
import { mountWithSetupResult } from '@core-test/mount-with-setup.ts'
import { useSchemaWithOptionalTag } from '@core-test/query-builder.ts'
import { flushPromises, type VueWrapper } from '@vue/test-utils'
import { h, nextTick, ref } from 'vue'

async function openQueryBuilderModal(initialFilter: string) {
  const { wrapper, result } = mountWithSetupResult(
    () => {
      const filter = ref(initialFilter)

      const { hasTag, schema } = useSchemaWithOptionalTag()

      return {
        result: { filter, hasTag },
        render: () => [
          h(VtsQueryBuilder, {
            modelValue: filter.value,
            'onUpdate:modelValue': (value: string) => {
              filter.value = value
            },
            schema: schema.value,
          }),
          h(VtsOverlayList),
        ],
      }
    },
    { attachTo: document.body }
  )

  await wrapper.getComponent(VtsQueryBuilderButton).get('button').trigger('click')
  await vi.dynamicImportSettled()
  await flushPromises()

  return { modal: wrapper.getComponent(VtsQueryBuilderModal), ...result }
}

async function saveModal(modal: Pick<VueWrapper, 'get'>) {
  await modal.get('form').trigger('submit')
  await flushPromises()
}

it('applies the filter edited in its modal once saved', async () => {
  const { modal, filter } = await openQueryBuilderModal('name:web')

  await modal.get('input.value').setValue('db')
  await saveModal(modal)

  expect(filter.value).toBe('name:db')
})

it('keeps the edits of its modal when its schema changes before they are saved', async () => {
  const { modal, filter, hasTag } = await openQueryBuilderModal('name:web')

  await modal.get('input.value').setValue('db')
  hasTag.value = true
  await nextTick()
  await saveModal(modal)

  expect(filter.value).toBe('name:db')
})
