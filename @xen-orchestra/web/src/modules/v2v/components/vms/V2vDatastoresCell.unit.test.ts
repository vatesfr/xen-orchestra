import V2vDatastoresCell from '@/modules/v2v/components/vms/V2vDatastoresCell.vue'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { itEmitsOnClick } from '@core-test/emits-on-click.ts'
import { findButtonLabels } from '@core-test/get-button.ts'
import { mount } from '@vue/test-utils'

function mountCell(names: string[]) {
  return mount(V2vDatastoresCell, { props: { names }, global: createGlobalTestConfig() })
}

it('offers each datastore name, in order', () => {
  expect(findButtonLabels(mountCell(['ds-b', 'ds-a']))).toEqual(['ds-b', 'ds-a'])
})

itEmitsOnClick('filters by the datastore clicked', () => mountCell(['ds-a', 'ds-b']), 'ds-b', 'filter', ['ds-b'])

it('offers no datastore for a VM on none', () => {
  expect(findButtonLabels(mountCell([]))).toEqual([])
})
