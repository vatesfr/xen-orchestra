import { vRestricted } from '@core/directives/restricted.directive.ts'
import { vTooltip } from '@core/directives/tooltip.directive.ts'
import { findTooltipContents } from '@core-test/find-tooltip-contents.ts'
import { hover } from '@core-test/hover.ts'
import { t } from '@core-test/i18n.ts'
import { mountWithSetup } from '@core-test/mount-with-setup.ts'
import { h, nextTick, ref, withDirectives } from 'vue'

function mountButton({ tooltip }: { tooltip?: string } = {}) {
  const isRestricted = ref(true)
  const onClick = vi.fn()

  const wrapper = mountWithSetup(
    () => () => {
      const button = withDirectives(h('button', { onClick }), [[vRestricted, isRestricted.value]])

      if (tooltip === undefined) {
        return button
      }

      return withDirectives(button, [[vTooltip, tooltip]])
    },
    { attachTo: document.body }
  )

  return { button: wrapper.element as HTMLElement, isRestricted, onClick }
}

function click(button: HTMLElement) {
  const event = new MouseEvent('click', { bubbles: true, cancelable: true })

  button.dispatchEvent(event)

  return event
}

it('marks a restricted element as disabled for assistive technologies, without disabling it', () => {
  const { button } = mountButton()

  expect(button.getAttribute('aria-disabled')).toBe('true')
  expect(button.hasAttribute('disabled')).toBe(false)
})

it('blocks the click listeners of a restricted element', () => {
  const { button, onClick } = mountButton()

  click(button)

  expect(onClick).not.toHaveBeenCalled()
})

it('prevents the default action of a click on a restricted element', () => {
  const { button } = mountButton()

  const blockedClick = click(button)

  expect(blockedClick.defaultPrevented).toBe(true)
})

it('restricts the element only while its value is true', async () => {
  const { button, isRestricted, onClick } = mountButton()

  isRestricted.value = false
  await nextTick()
  const allowedClick = click(button)

  expect(button.hasAttribute('aria-disabled')).toBe(false)
  expect(allowedClick.defaultPrevented).toBe(false)
  expect(onClick).toHaveBeenCalledTimes(1)

  isRestricted.value = true
  await nextTick()
  click(button)

  expect(button.getAttribute('aria-disabled')).toBe('true')
  expect(onClick).toHaveBeenCalledTimes(1)
})

it('shows the permission tooltip while the restricted element is hovered', () => {
  const { button } = mountButton()

  hover(button)

  expect(findTooltipContents()).toEqual([t('permission-required')])

  button.dispatchEvent(new MouseEvent('mouseleave'))

  expect(findTooltipContents()).toEqual([])
})

it('shows the permission tooltip while the restricted element is focused', () => {
  const { button } = mountButton()

  button.focus()

  expect(findTooltipContents()).toEqual([t('permission-required')])

  button.blur()

  expect(findTooltipContents()).toEqual([])
})

it('hides the permission tooltip when the mouse leaves a restricted element focused by a click', () => {
  const { button } = mountButton()

  hover(button)
  button.dispatchEvent(new FocusEvent('focusin'))
  button.dispatchEvent(new MouseEvent('mouseleave'))

  expect(findTooltipContents()).toEqual([])
})

it('shows the permission tooltip in place of the one the element already has', () => {
  const { button } = mountButton({ tooltip: 'Name' })

  hover(button)

  expect(findTooltipContents()).toEqual([t('permission-required')])
})

it('shows the tooltip the element already has once it is no longer restricted', async () => {
  const { button, isRestricted } = mountButton({ tooltip: 'Name' })

  hover(button)
  isRestricted.value = false
  await nextTick()

  expect(findTooltipContents()).toEqual(['Name'])
})
