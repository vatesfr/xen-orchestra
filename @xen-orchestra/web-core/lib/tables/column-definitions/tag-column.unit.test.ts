import { useTagColumn } from '@core/tables/column-definitions/tag-column.ts'
import type { FixedWidthColumnConfig } from '@core/tables/types.ts'
import { mountWithSetup } from '@core-test/mount-with-setup.ts'
import { h } from 'vue'

function mountTagCell(config?: FixedWidthColumnConfig) {
  return mountWithSetup(() => {
    const { renderBody } = useTagColumn(config)

    return () => h('table', h('tbody', h('tr', renderBody(['web', 'db']))))
  })
}

describe('useTagColumn', () => {
  it('lets its cells follow their tags by default', () => {
    expect(mountTagCell().get('td').classes()).not.toContain('fixed-width')
  })

  it('gives its cells a fixed width when asked to', () => {
    expect(mountTagCell({ fixedWidth: true }).get('td').classes()).toContain('fixed-width')
  })
})
