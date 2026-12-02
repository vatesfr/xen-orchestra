import VtsDropdownTitle from '@core/components/dropdown/VtsDropdownTitle.vue'
import VtsMobileMenu, { type MobileMenuController } from '@core/components/menu/VtsMobileMenu.vue'
import { IK_CLOSE_MENU, IK_MOBILE_MENU } from '@core/utils/injection-keys.util.ts'
import { createGlobalTestConfig } from '@core-test/create-global-test-config.ts'
import { clickButton, getButton } from '@core-test/get-button.ts'
import { t } from '@core-test/i18n.ts'
import { pressEscape } from '@core-test/keyboard.ts'
import { findMobileMenuPanel, findMobileMenuTitle } from '@core-test/mobile-menu.ts'
import { registerModal } from '@core-test/register-modal.ts'
import { mount, type VueWrapper } from '@vue/test-utils'
import { createTextVNode, defineComponent, h, inject } from 'vue'

const CLOSE = t('action:close')

const GO_BACK = t('action:go-back')

const CLOSED_TRIGGER = { hasPopup: 'dialog', isExpanded: 'false', controls: undefined, isOpen: 'false' }

// What the items of a menu do with it: open a submenu in place, or close it after their action
const MenuItems = defineComponent({
  props: { level: { type: Number, default: 1 } },
  setup(props) {
    const mobileMenu = inject(IK_MOBILE_MENU) as MobileMenuController
    const closeMenu = inject(IK_CLOSE_MENU) as () => void

    return () =>
      h('div', [
        h('p', { class: 'menu-level' }, `Level ${props.level}`),
        h(
          'button',
          {
            onClick: () =>
              mobileMenu.openSubmenu({
                title: () => [createTextVNode(`Submenu ${props.level}`)],
                content: () => [h(MenuItems, { level: props.level + 1 })],
              }),
          },
          'Open submenu'
        ),
        h('button', { onClick: closeMenu }, 'Act'),
      ])
  },
})

// The trigger can reach the menu closing too, while the menu is closed
const CloseFromTrigger = defineComponent({
  setup() {
    const closeMenu = inject(IK_CLOSE_MENU) as () => void

    return () => h('button', { onClick: closeMenu }, 'Close from the trigger')
  },
})

function mountMenu({ sectionTitle }: { sectionTitle?: string } = {}) {
  return mount(VtsMobileMenu, {
    props: { title: 'Menu', sectionTitle },
    global: createGlobalTestConfig(),
    slots: {
      trigger: ({ open, isOpen, bindings }) => [
        h('button', { ...bindings, onClick: open }, 'Open'),
        h('span', { class: 'is-open' }, String(isOpen)),
        h(CloseFromTrigger),
      ],
      default: () => h(MenuItems),
    },
  })
}

async function mountOpenMenu(options?: { sectionTitle?: string }) {
  const wrapper = mountMenu(options)

  await clickButton(wrapper, 'Open')

  return wrapper
}

function findContent(wrapper: VueWrapper) {
  return findMobileMenuPanel(wrapper).get('.menu-level').text()
}

// The bindings of the trigger, and the `isOpen` it is given
function findTriggerState(wrapper: VueWrapper) {
  const {
    'aria-haspopup': hasPopup,
    'aria-expanded': isExpanded,
    'aria-controls': controls,
  } = getButton(wrapper, 'Open').attributes()

  return { hasPopup, isExpanded, controls, isOpen: wrapper.get('.is-open').text() }
}

async function openSubmenu(wrapper: VueWrapper) {
  await clickButton(findMobileMenuPanel(wrapper), 'Open submenu')
}

it('stays closed until its trigger opens it', () => {
  const wrapper = mountMenu()

  expect(findMobileMenuPanel(wrapper).exists()).toBe(false)
  expect(findTriggerState(wrapper)).toEqual(CLOSED_TRIGGER)
})

it('opens as a modal dialog named after its title, which its trigger controls', async () => {
  const wrapper = await mountOpenMenu()
  const panel = findMobileMenuPanel(wrapper)

  expect(panel.attributes('role')).toBe('dialog')
  expect(panel.attributes('aria-modal')).toBe('true')
  expect(findMobileMenuTitle(wrapper)).toBe('Menu')
  expect(findContent(wrapper)).toBe('Level 1')
  expect(findTriggerState(wrapper)).toEqual({
    hasPopup: 'dialog',
    isExpanded: 'true',
    controls: panel.attributes('id'),
    isOpen: 'true',
  })
})

it.each([
  ['renders the section title above the items when one is passed', 'Section', ['Section']],
  ['renders no section title when none is passed', undefined, []],
])('%s', async (_, sectionTitle, expected) => {
  const wrapper = await mountOpenMenu({ sectionTitle })

  expect(
    findMobileMenuPanel(wrapper)
      .findAllComponents(VtsDropdownTitle)
      .map(title => title.text())
  ).toEqual(expected)
})

it('opens a submenu in place, titled by it', async () => {
  const wrapper = await mountOpenMenu()

  await openSubmenu(wrapper)

  expect(findMobileMenuTitle(wrapper)).toBe('Submenu 1')
  expect(findContent(wrapper)).toBe('Level 2')
})

it.each([
  ['closes the menu', 0, CLOSE],
  ['goes back to the menu', 1, GO_BACK],
  ['goes back to the parent submenu', 2, GO_BACK],
])('names the back button after what it does when it %s', async (_, submenuCount, label) => {
  const wrapper = await mountOpenMenu()

  for (let count = 0; count < submenuCount; count++) {
    await openSubmenu(wrapper)
  }

  expect(getButton(findMobileMenuPanel(wrapper), label).text()).toBe('')
})

it.each([
  ['the back button', (wrapper: VueWrapper, label: string) => clickButton(findMobileMenuPanel(wrapper), label)],
  ['Escape', () => pressEscape()],
])('leaves the submenus one by one with %s, then closes', async (_, goBack) => {
  const wrapper = await mountOpenMenu()
  await openSubmenu(wrapper)
  await openSubmenu(wrapper)

  await goBack(wrapper, GO_BACK)

  expect(findMobileMenuTitle(wrapper)).toBe('Submenu 1')

  await goBack(wrapper, GO_BACK)

  expect(findMobileMenuTitle(wrapper)).toBe('Menu')

  await goBack(wrapper, CLOSE)

  expect(findMobileMenuPanel(wrapper).exists()).toBe(false)
})

it.each([
  [
    'an Escape already handled',
    () => document.body.addEventListener('keydown', event => event.preventDefault(), { once: true }),
  ],
  ['an Escape while a modal is open', registerModal],
])('ignores %s', async (_, setUp) => {
  const wrapper = await mountOpenMenu()
  setUp()

  await pressEscape(document.body)

  expect(findMobileMenuPanel(wrapper).exists()).toBe(true)
})

it('opens on its root menu again, whatever submenu it was closed on', async () => {
  const wrapper = await mountOpenMenu()
  await openSubmenu(wrapper)

  await clickButton(findMobileMenuPanel(wrapper), 'Act')
  await clickButton(wrapper, 'Open')

  expect(findMobileMenuTitle(wrapper)).toBe('Menu')
  expect(findContent(wrapper)).toBe('Level 1')
})

it('closes once an item has run its action, and tells it', async () => {
  const wrapper = await mountOpenMenu()

  await clickButton(findMobileMenuPanel(wrapper), 'Act')

  expect(findMobileMenuPanel(wrapper).exists()).toBe(false)
  expect(findTriggerState(wrapper)).toEqual(CLOSED_TRIGGER)
  expect(wrapper.emitted('action')).toHaveLength(1)
})

it('tells no action when closed already', async () => {
  const wrapper = mountMenu()

  await clickButton(wrapper, 'Close from the trigger')

  expect(wrapper.emitted('action')).toBeUndefined()
})
