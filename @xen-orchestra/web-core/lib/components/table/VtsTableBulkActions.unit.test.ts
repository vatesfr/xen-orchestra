import VtsActionItems from '@core/components/menu/VtsActionItems.vue'
import VtsTableBulkActions, { type TableBulkAction } from '@core/components/table/VtsTableBulkActions.vue'
import UiActionsTitle from '@core/components/ui/actions-title/UiActionsTitle.vue'
import UiButton from '@core/components/ui/button/UiButton.vue'
import type { useCollapseOnOverflow } from '@core/composables/collapse-on-overflow.composable.ts'
import { createGlobalTestConfig } from '@core-test/create-global-test-config.ts'
import { t } from '@core-test/i18n.ts'
import { mount, type VueWrapper } from '@vue/test-utils'
import type { Window as HappyDomWindow } from 'happy-dom'

// No layout in a unit test, so nothing overflows on its own: a test sets how many actions collapse
const { collapsedCount, resetCollapsedCount } = await vi.hoisted(async () => {
  const { ref } = await import('vue')

  return { collapsedCount: ref(0), resetCollapsedCount: vi.fn() }
})

vi.mock(import('@core/composables/collapse-on-overflow.composable.ts'), () => ({
  useCollapseOnOverflow: (() => ({
    collapsedCount,
    reset: resetCollapsedCount,
  })) as unknown as typeof useCollapseOnOverflow,
}))

beforeEach(() => {
  collapsedCount.value = 0
  resetCollapsedCount.mockReset()
})

const LARGE_SCREEN_WIDTH = 1280
const SMALL_SCREEN_WIDTH = 500

function createAction(label: string, overrides: Partial<TableBulkAction> = {}) {
  return { label, onClick: vi.fn(), ...overrides } as TableBulkAction
}

function createActions() {
  return [
    createAction('Pinned first', { pinned: true }),
    createAction('Second'),
    createAction('Third'),
    createAction('Fourth'),
    createAction('Pinned last', { pinned: true }),
  ]
}

function mountBulkActions({
  actions = createActions(),
  collapsed = 0,
  width = LARGE_SCREEN_WIDTH,
}: { actions?: TableBulkAction[]; collapsed?: number; width?: number } = {}) {
  ;(window as unknown as HappyDomWindow).happyDOM.setViewport({ width })
  collapsedCount.value = collapsed

  return mount(VtsTableBulkActions, {
    props: { actions },
    global: createGlobalTestConfig(),
  })
}

function findInlineButtons(wrapper: VueWrapper) {
  return wrapper.findAllComponents(UiButton).filter(button => button.element.closest('.inline-actions') !== null)
}

function findInlineLabels(wrapper: VueWrapper) {
  return findInlineButtons(wrapper).map(button => button.text())
}

async function findMenuLabels(wrapper: VueWrapper) {
  const trigger = wrapper.findAll('button').find(button => button.text() === t('table-actions'))

  if (trigger === undefined) {
    return []
  }

  await trigger.trigger('click')

  return wrapper
    .getComponent(VtsActionItems)
    .props('actions')
    .map(action => action.label)
}

async function readLayout(options: Parameters<typeof mountBulkActions>[0] = {}) {
  const wrapper = mountBulkActions(options)

  return {
    hasPlainTitle: wrapper.findComponent(UiActionsTitle).exists(),
    inline: findInlineLabels(wrapper),
    menu: await findMenuLabels(wrapper),
  }
}

describe('on a large screen', () => {
  it('shows every action inline under a plain title while nothing overflows', async () => {
    expect(await readLayout()).toEqual({
      hasPlainTitle: true,
      inline: ['Pinned first', 'Second', 'Third', 'Fourth', 'Pinned last'],
      menu: [],
    })
  })

  it('moves the unpinned actions to the table actions menu one by one, starting from the last', async () => {
    expect(await readLayout({ collapsed: 1 })).toEqual({
      hasPlainTitle: false,
      inline: ['Pinned first', 'Second', 'Third', 'Pinned last'],
      menu: ['Fourth'],
    })

    expect(await readLayout({ collapsed: 2 })).toEqual({
      hasPlainTitle: false,
      inline: ['Pinned first', 'Second', 'Pinned last'],
      menu: ['Third', 'Fourth'],
    })
  })

  it('keeps the pinned actions inline until every other action is in the menu', async () => {
    expect(await readLayout({ collapsed: 3 })).toEqual({
      hasPlainTitle: false,
      inline: ['Pinned first', 'Pinned last'],
      menu: ['Second', 'Third', 'Fourth'],
    })
  })

  it('moves every action to the menu, in their order, once the pinned ones overflow too', async () => {
    expect(await readLayout({ collapsed: 4 })).toEqual({
      hasPlainTitle: false,
      inline: [],
      menu: ['Pinned first', 'Second', 'Third', 'Fourth', 'Pinned last'],
    })
  })

  it('moves every action to the menu when none is pinned and all overflow', async () => {
    const actions = [createAction('First'), createAction('Second')]

    expect(await readLayout({ actions, collapsed: 2 })).toEqual({
      hasPlainTitle: false,
      inline: [],
      menu: ['First', 'Second'],
    })
  })
})

describe('on a small screen', () => {
  it('offers every action in the menu even when nothing overflows', async () => {
    expect(await readLayout({ width: SMALL_SCREEN_WIDTH })).toEqual({
      hasPlainTitle: false,
      inline: [],
      menu: ['Pinned first', 'Second', 'Third', 'Fourth', 'Pinned last'],
    })
  })
})

describe('inline actions', () => {
  it('runs an action on click', async () => {
    const action = createAction('Run')
    const wrapper = mountBulkActions({ actions: [action] })

    await findInlineButtons(wrapper)[0].trigger('click')

    expect(action.onClick).toHaveBeenCalledOnce()
  })

  it('keeps the danger and warning accents, and falls back to brand', () => {
    const actions = [
      createAction('Danger', { accent: 'danger' }),
      createAction('Warning', { accent: 'warning' }),
      createAction('Default'),
    ]

    const accents = findInlineButtons(mountBulkActions({ actions })).map(button => button.props('accent'))

    expect(accents).toEqual(['danger', 'warning', 'brand'])
  })

  it('reflects the disabled and busy states of an action', () => {
    const actions = [createAction('Disabled', { disabled: true }), createAction('Busy', { busy: true })]

    const states = findInlineButtons(mountBulkActions({ actions })).map(button => ({
      disabled: button.props('disabled'),
      busy: button.props('busy'),
    }))

    expect(states).toEqual([
      { disabled: true, busy: undefined },
      { disabled: undefined, busy: true },
    ])
  })

  it('restricts the button of a restricted action', () => {
    const actions = [createAction('Restricted', { restricted: true }), createAction('Allowed')]

    const restrictions = findInlineButtons(mountBulkActions({ actions })).map(button => button.props('restricted'))

    expect(restrictions).toEqual([true, undefined])
  })
})

describe('measurement', () => {
  it('measures the actions again when their labels change', async () => {
    const wrapper = mountBulkActions()

    await wrapper.setProps({ actions: [createAction('Renamed')] })

    expect(resetCollapsedCount).toHaveBeenCalledOnce()
  })

  it('keeps the measurement when only the state of an action changes', async () => {
    const wrapper = mountBulkActions({ actions: [createAction('Same')] })

    await wrapper.setProps({ actions: [createAction('Same', { disabled: true })] })

    expect(resetCollapsedCount).not.toHaveBeenCalled()
  })
})
