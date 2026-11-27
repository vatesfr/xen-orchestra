import V2vDatastoresCell from '@/modules/v2v/components/vms/V2vDatastoresCell.vue'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { findButtonLabels, getButton } from '@core-test/get-button.ts'
import { mount } from '@vue/test-utils'

function mountCell(names: string[]) {
  return mount(V2vDatastoresCell, { props: { names }, global: createGlobalTestConfig() })
}

it('offers each datastore name, in order', () => {
  expect(findButtonLabels(mountCell(['ds-b', 'ds-a']))).toEqual(['ds-b', 'ds-a'])
})

it('filters by the datastore clicked', async () => {
  const wrapper = mountCell(['ds-a', 'ds-b'])

  await getButton(wrapper, 'ds-b').trigger('click')

  expect(wrapper.emitted('filter')).toEqual([['ds-b']])
})

it('offers no datastore for a VM on none', () => {
  expect(findButtonLabels(mountCell([]))).toEqual([])
})
