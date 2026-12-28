import { useTreeFocus } from '@core/composables/tree-focus.composable.ts'
import { getButton } from '@core-test/get-button.ts'
import { mountWithSetup } from '@core-test/mount-with-setup.ts'
import { flushPromises } from '@vue/test-utils'
import { promiseTimeout } from '@vueuse/core'
import { h, ref, useTemplateRef } from 'vue'

type Row = { id: string; key: string; hasToggle?: boolean }

async function mountTreeList({
  initialRows = [
    { id: 'host-1', key: 'first' },
    { id: 'host-2', key: 'second' },
  ],
}: { initialRows?: Row[] } = {}) {
  const rows = ref(initialRows)

  const wrapper = mountWithSetup(
    () => {
      useTreeFocus(useTemplateRef<HTMLElement>('list'))

      return () => [
        h(
          'ul',
          { ref: 'list' },
          rows.value.map(({ id, key, hasToggle = true }) =>
            h('li', { key, 'data-row-id': id }, [
              hasToggle ? h('button', 'Toggle') : undefined,
              h('a', { href: '#' }, id),
              h('button', 'Actions'),
            ])
          )
        ),
        h('input'),
      ]
    },
    { attachTo: document.body }
  )

  await flushPromises()

  async function setRows(newRows: Row[]) {
    rows.value = newRows
    await flushPromises()
  }

  return {
    setRows,
    focusLink: (id: string) => wrapper.get<HTMLElement>(`[data-row-id="${id}"] a`).element.focus(),
    focusToggle: (id: string) => getButton(wrapper.get(`[data-row-id="${id}"]`), 'Toggle').element.focus(),
    input: wrapper.get('input').element,
  }
}

describe('useTreeFocus', () => {
  it('follows the row when its element is given to another row', async () => {
    const { setRows, focusLink } = await mountTreeList()

    focusLink('host-1')
    await setRows([
      { id: 'host-2', key: 'first' },
      { id: 'host-1', key: 'second' },
    ])

    expect(document.activeElement?.textContent).toBe('host-1')
  })

  it('gives the focus back to the row when its element is removed', async () => {
    const { setRows, focusLink } = await mountTreeList()

    focusLink('host-1')
    await setRows([{ id: 'host-1', key: 'third' }])

    expect(document.activeElement?.textContent).toBe('host-1')
  })

  it.each([
    { change: 'gets a toggle', hadToggle: false, hasToggle: true },
    { change: 'loses its toggle', hadToggle: true, hasToggle: false },
  ])('gives the focus back to the link of a row that $change', async ({ hadToggle, hasToggle }) => {
    const { setRows, focusLink } = await mountTreeList({
      initialRows: [{ id: 'host-1', key: 'first', hasToggle: hadToggle }],
    })

    focusLink('host-1')
    await setRows([{ id: 'host-1', key: 'second', hasToggle }])

    expect(document.activeElement?.textContent).toBe('host-1')
  })

  it('gives the focus to the link of a row whose focused toggle is removed', async () => {
    const { setRows, focusToggle } = await mountTreeList()

    focusToggle('host-1')
    await setRows([{ id: 'host-1', key: 'third', hasToggle: false }])

    expect(document.activeElement?.textContent).toBe('host-1')
  })

  it('does not give the focus back to a row that left the list and came back', async () => {
    const { setRows, focusLink } = await mountTreeList()

    focusLink('host-1')
    await setRows([{ id: 'host-2', key: 'first' }])
    await setRows([
      { id: 'host-2', key: 'first' },
      { id: 'host-1', key: 'second' },
    ])

    expect(document.activeElement?.textContent).not.toBe('host-1')
  })

  it('does not take the focus back once it left the list', async () => {
    const { setRows, focusLink, input } = await mountTreeList()

    focusLink('host-1')
    input.focus()
    await setRows([{ id: 'host-1', key: 'third' }])

    expect(document.activeElement).toBe(input)

    input.blur()
    await setRows([{ id: 'host-1', key: 'fourth' }])

    expect(document.activeElement).toBe(document.body)
  })

  it('does not take the focus back after a blur', async () => {
    const { setRows, focusLink } = await mountTreeList()

    focusLink('host-1')
    ;(document.activeElement as HTMLElement).blur()
    await promiseTimeout(0)
    await setRows([{ id: 'host-1', key: 'third' }])

    expect(document.activeElement).toBe(document.body)
  })
})
