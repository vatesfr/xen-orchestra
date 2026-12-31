import { useAddressColumn } from '@core/tables/column-definitions/address-column.ts'
import { mountWithSetup } from '@core-test/mount-with-setup.ts'
import { h } from 'vue'

describe('useAddressColumn', () => {
  it('caps its cells, so that a long address does not widen its column', () => {
    const wrapper = mountWithSetup(() => {
      const { renderBody } = useAddressColumn()

      return () => h('table', h('tbody', h('tr', renderBody(['fe80::d1f2:8bff:fe6d:3be0']))))
    })

    expect(wrapper.get('td').classes()).toContain('capped')
  })
})
