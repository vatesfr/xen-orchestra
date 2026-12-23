import VtsTableProperties from '@core/components/table/VtsTableProperties.vue'
import UiTableProperties, { type TableProperty } from '@core/components/ui/table-properties/UiTableProperties.vue'
import { createGlobalTestConfig } from '@core-test/create-global-test-config.ts'
import { getButton } from '@core-test/get-button.ts'
import { t } from '@core-test/i18n.ts'
import { getPropertyCheckbox } from '@core-test/table-properties.ts'
import { mount, type VueWrapper } from '@vue/test-utils'
import type { Window as HappyDomWindow } from 'happy-dom'
import { nextTick } from 'vue'

const LARGE_SCREEN_WIDTH = 1280

const SMALL_SCREEN_WIDTH = 400

const properties: TableProperty[] = [
  { id: 'description', label: 'Description', visible: false },
  { id: 'vcpus', label: 'vCPUs', visible: true },
]

function setScreenWidth(width: number) {
  ;(window as unknown as HappyDomWindow).happyDOM.setViewport({ width })
}

function mountTableProperties({ width = LARGE_SCREEN_WIDTH }: { width?: number } = {}) {
  setScreenWidth(width)

  return mount(VtsTableProperties, {
    props: { properties },
    global: createGlobalTestConfig(),
    attachTo: document.body,
  })
}

function getTrigger(wrapper: VueWrapper) {
  return getButton(wrapper, t('properties'))
}

async function openPanel(wrapper: VueWrapper) {
  await getTrigger(wrapper).trigger('click')

  return wrapper.getComponent(UiTableProperties)
}

function isPanelOpen(wrapper: VueWrapper) {
  return wrapper.findComponent(UiTableProperties).exists()
}

it('opens the panel of the properties from its button', async () => {
  const wrapper = mountTableProperties()

  expect(isPanelOpen(wrapper)).toBe(false)

  const panel = await openPanel(wrapper)

  expect(panel.props('properties')).toEqual(properties)
  expect(panel.props('mobile')).toBe(false)
  expect(getTrigger(wrapper).attributes('aria-expanded')).toBe('true')
})

it('forwards the changes made in the panel', async () => {
  const wrapper = mountTableProperties()
  const panel = await openPanel(wrapper)

  await getPropertyCheckbox(panel, 'Description').setValue(true)
  await getButton(panel, t('action:see-all')).trigger('click')
  await getButton(panel, t('action:hide-all')).trigger('click')

  expect({
    toggle: wrapper.emitted('toggle'),
    showAll: wrapper.emitted('showAll'),
    hideAll: wrapper.emitted('hideAll'),
  }).toEqual({
    toggle: [['description', true]],
    showAll: [[]],
    hideAll: [[]],
  })
})

it('closes the panel from its close button', async () => {
  const wrapper = mountTableProperties()
  const panel = await openPanel(wrapper)

  await getButton(panel, t('action:close')).trigger('click')

  expect(isPanelOpen(wrapper)).toBe(false)
})

it('closes the panel from its button', async () => {
  const wrapper = mountTableProperties()
  await openPanel(wrapper)

  await getTrigger(wrapper).trigger('click')

  expect(isPanelOpen(wrapper)).toBe(false)
})

it('closes the panel on Escape', async () => {
  const wrapper = mountTableProperties()
  await openPanel(wrapper)

  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
  await nextTick()

  expect(isPanelOpen(wrapper)).toBe(false)
})

it('opens the mobile panel on a small screen', async () => {
  const wrapper = mountTableProperties({ width: SMALL_SCREEN_WIDTH })
  const panel = await openPanel(wrapper)

  expect(panel.props('mobile')).toBe(true)
  expect(panel.attributes('aria-modal')).toBe('true')
})

it('closes the panel when the screen becomes small, giving the focus back to its button', async () => {
  const wrapper = mountTableProperties()
  const panel = await openPanel(wrapper)
  getPropertyCheckbox(panel, 'Description').element.focus()

  setScreenWidth(SMALL_SCREEN_WIDTH)
  await nextTick()

  expect(isPanelOpen(wrapper)).toBe(false)
  expect(document.activeElement).toBe(getTrigger(wrapper).element)
})

it('leaves the focus where it is when the screen becomes small once the panel is closed', async () => {
  const wrapper = mountTableProperties()
  const panel = await openPanel(wrapper)
  getPropertyCheckbox(panel, 'Description').element.focus()
  await getTrigger(wrapper).trigger('click')

  setScreenWidth(SMALL_SCREEN_WIDTH)
  await nextTick()

  expect(isPanelOpen(wrapper)).toBe(false)
  expect(document.activeElement).not.toBe(getTrigger(wrapper).element)
})
