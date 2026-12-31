import VtsLinkCell from '@core/components/table/cells/VtsLinkCell.vue'
import VtsTextCell from '@core/components/table/cells/VtsTextCell.vue'
import { useLinkOrTextColumn } from '@core/tables/column-definitions/link-or-text-column.ts'
import type { FlexibleColumnConfig } from '@core/tables/types.ts'
import { findLinks } from '@core-test/find-links.ts'
import { mountWithSetup } from '@core-test/mount-with-setup.ts'
import { h } from 'vue'

const LINK = { label: 'Local storage', href: '/sr/1' }

const TEXT = { label: 'VM not found' }

function mountLinkOrTextCell(link: { label: string; href?: string }, config?: FlexibleColumnConfig) {
  return mountWithSetup(() => {
    const { renderBody } = useLinkOrTextColumn(config)

    return () => h('table', h('tbody', h('tr', renderBody(link))))
  })
}

describe('useLinkOrTextColumn', () => {
  it('renders a link to its target', () => {
    expect(findLinks(mountLinkOrTextCell(LINK))).toEqual([['Local storage', '/sr/1']])
  })

  it('renders a plain text without a target', () => {
    const wrapper = mountLinkOrTextCell(TEXT)

    expect(findLinks(wrapper)).toEqual([])
    expect(wrapper.get('td').text()).toBe('VM not found')
  })

  it.each([
    ['a link', LINK, VtsLinkCell],
    ['a plain text', TEXT, VtsTextCell],
  ])('lets %s follow its content by default', (_, link, cell) => {
    expect(mountLinkOrTextCell(link).getComponent(cell).props('flexible')).toBeFalsy()
  })

  it.each([
    ['a link', LINK, VtsLinkCell],
    ['a plain text', TEXT, VtsTextCell],
  ])('makes %s flexible when asked to, still showing its label', (_, link, cell) => {
    const wrapper = mountLinkOrTextCell(link, { flexible: true })

    expect(wrapper.getComponent(cell).props('flexible')).toBe(true)
    expect(wrapper.get('td').text()).toBe(link.label)
  })
})
