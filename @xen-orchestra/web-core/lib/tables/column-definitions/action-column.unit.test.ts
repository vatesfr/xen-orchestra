import UiButtonIcon from '@core/components/ui/button-icon/UiButtonIcon.vue'
import { useActionColumn } from '@core/tables/column-definitions/action-column.ts'
import { mountWithSetup } from '@core-test/mount-with-setup.ts'
import { h } from 'vue'

function mountActionCell(onClick?: () => void) {
  return mountWithSetup(() => {
    const { renderBody } = useActionColumn({})

    return () =>
      h('table', h('tbody', h('tr', renderBody({ onClick, actions: [{ label: 'Delete', onClick: vi.fn() }] }))))
  })
}

function findButtonIcons(wrapper: ReturnType<typeof mountActionCell>) {
  return wrapper.findAllComponents(UiButtonIcon).map(button => button.props('icon'))
}

describe('useActionColumn', () => {
  it('renders the eye button before the actions menu', () => {
    expect(findButtonIcons(mountActionCell(vi.fn()))).toEqual(['fa:eye', 'action:more-actions'])
  })

  it('runs the click handler when clicking on the eye button', async () => {
    const onClick = vi.fn()

    await mountActionCell(onClick).getComponent(UiButtonIcon).trigger('click')

    expect(onClick).toHaveBeenCalledOnce()
  })

  it('renders only the actions menu without a click handler', () => {
    expect(findButtonIcons(mountActionCell())).toEqual(['action:more-actions'])
  })
})
