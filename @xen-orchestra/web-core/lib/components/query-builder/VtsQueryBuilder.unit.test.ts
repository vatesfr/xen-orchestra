import VtsOverlayCancelButton from '@core/components/overlay/VtsOverlayCancelButton.vue'
import VtsOverlayList from '@core/components/overlay/VtsOverlayList.vue'
import VtsQueryBuilder from '@core/components/query-builder/VtsQueryBuilder.vue'
import VtsQueryBuilderButton from '@core/components/query-builder/VtsQueryBuilderButton.vue'
import VtsQueryBuilderModal from '@core/components/query-builder/VtsQueryBuilderModal.vue'
import { mountWithSetupResult } from '@core-test/mount-with-setup.ts'
import { findPropertyLabels, useSchemaWithOptionalTag } from '@core-test/query-builder.ts'
import { flushPromises, type VueWrapper } from '@vue/test-utils'
import { h, nextTick, ref } from 'vue'

async function openModal(wrapper: Pick<VueWrapper, 'getComponent'>) {
  await wrapper.getComponent(VtsQueryBuilderButton).get('button').trigger('click')
  await vi.dynamicImportSettled()
  await flushPromises()

  return wrapper.getComponent(VtsQueryBuilderModal)
}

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

  return { modal: await openModal(wrapper), reopenModal: () => openModal(wrapper), ...result }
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

it('drops the edits of its modal once cancelled', async () => {
  const { modal, filter, reopenModal } = await openQueryBuilderModal('name:web')

  await modal.get('input.value').setValue('db')
  await modal.getComponent(VtsOverlayCancelButton).trigger('click')
  await flushPromises()

  expect(filter.value).toBe('name:web')
  expect((await reopenModal()).get<HTMLInputElement>('input.value').element.value).toBe('web')
})

it('keeps the edits of its modal when its schema changes before they are saved', async () => {
  const { modal, filter, hasTag } = await openQueryBuilderModal('name:web')

  await modal.get('input.value').setValue('db')
  hasTag.value = true
  await nextTick()
  await saveModal(modal)

  expect(filter.value).toBe('name:db')
})

it('offers the properties of its new schema when its modal reopens after being saved unchanged', async () => {
  const { modal, hasTag, reopenModal } = await openQueryBuilderModal('name:web')

  hasTag.value = true
  await nextTick()
  await saveModal(modal)

  const reopenedModal = await reopenModal()

  expect(findPropertyLabels(reopenedModal.props('modelValue'))).toEqual(['Any property', 'Name', 'Tag'])
})
