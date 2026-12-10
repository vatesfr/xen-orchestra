import { useMenuPopup } from '@core/composables/menu-popup.composable.ts'
import { createGlobalTestConfig } from '@core-test/create-global-test-config.ts'
import { mountWithSetupResult } from '@core-test/mount-with-setup.ts'
import { provideOverlayKey, registerOverlay } from '@core-test/overlay.ts'
import { h, nextTick, ref, useTemplateRef } from 'vue'

type PopupOptions = Partial<Pick<Parameters<typeof useMenuPopup>[1], 'closesOnClickOutside' | 'hasOpenSubmenu'>> & {
  overlayKey?: symbol
}

async function mountOpenPopup({ overlayKey, ...options }: PopupOptions = {}) {
  const onClosed = vi.fn()
  const isOpen = ref(false)

  const { wrapper, result: popup } = mountWithSetupResult(
    () => {
      const anchor = useTemplateRef<HTMLElement>('anchor')

      return {
        result: useMenuPopup(useTemplateRef<HTMLElement>('menu'), {
          isOpen,
          anchor: () => anchor.value ?? undefined,
          placement: 'right-start',
          closesOnClickOutside: true,
          hasOpenSubmenu: false,
          onClosed,
          ...options,
        }),
        render: () =>
          h('div', [
            h('button', { ref: 'anchor', class: 'anchor' }, 'Actions'),
            h('button', { class: 'outside' }, 'Outside'),
            isOpen.value ? h('ul', { ref: 'menu', class: 'menu-list' }, [h('li', [h('button', 'Item')])]) : null,
          ]),
      }
    },
    {
      attachTo: document.body,
      global: createGlobalTestConfig({
        provide: provideOverlayKey(overlayKey),
      }),
    }
  )

  isOpen.value = true
  await nextTick()

  return { wrapper, onClosed, isOpen, popup }
}

function pressEscape() {
  const event = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })

  window.dispatchEvent(event)

  return event
}

describe('useMenuPopup', () => {
  it('places the menu against its anchor and exposes the side it ends up on', async () => {
    const { popup } = await mountOpenPopup()

    expect(popup.placementSide.value).toBe('right')
  })

  it('closes on Escape and gives the focus back to its anchor', async () => {
    const { wrapper, onClosed, isOpen } = await mountOpenPopup()

    const event = pressEscape()
    await nextTick()

    expect(isOpen.value).toBe(false)
    expect(event.defaultPrevented).toBe(true)
    expect(document.activeElement).toBe(wrapper.get('.anchor').element)
    expect(onClosed).toHaveBeenCalled()
  })

  it('leaves Escape to its open submenu', async () => {
    const { isOpen } = await mountOpenPopup({ hasOpenSubmenu: true })

    pressEscape()
    await nextTick()

    expect(isOpen.value).toBe(true)
  })

  it('leaves Escape to a modal opened after it', async () => {
    const { isOpen } = await mountOpenPopup()

    registerOverlay()

    const event = pressEscape()
    await nextTick()

    expect(isOpen.value).toBe(true)
    expect(event.defaultPrevented).toBe(false)
  })

  it('gives the focus back to its anchor when it closes with the focus inside', async () => {
    const { wrapper, popup } = await mountOpenPopup()

    wrapper.get<HTMLElement>('.menu-list button').element.focus()
    popup.close()
    await nextTick()

    expect(document.activeElement).toBe(wrapper.get('.anchor').element)
  })

  it.each([
    { closesOnClickOutside: true, expected: false },
    { closesOnClickOutside: false, expected: true },
  ])(
    'stays open after a click outside: $expected, when closesOnClickOutside is $closesOnClickOutside',
    async ({ closesOnClickOutside, expected }) => {
      const { wrapper, isOpen } = await mountOpenPopup({ closesOnClickOutside })

      const outside = wrapper.get('.outside')

      await outside.trigger('pointerdown')
      await outside.trigger('click')

      expect(isOpen.value).toBe(expected)
    }
  )

  it('stops listening to clicks outside once unmounted', async () => {
    const { wrapper, isOpen } = await mountOpenPopup()

    wrapper.unmount()
    document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
    document.body.dispatchEvent(new MouseEvent('click', { bubbles: true }))

    expect(isOpen.value).toBe(true)
  })
})

describe('isInCurrentOverlay', () => {
  it('is false for a menu opened from the page', async () => {
    const { popup } = await mountOpenPopup()

    registerOverlay()

    expect(popup.isInCurrentOverlay.value).toBe(false)
  })

  it('is true for a menu opened from the topmost modal', async () => {
    const modalKey = Symbol('modal')
    const { popup } = await mountOpenPopup({ overlayKey: modalKey })

    registerOverlay(modalKey)

    expect(popup.isInCurrentOverlay.value).toBe(true)
  })

  it('turns false once a modal opens over the one of the menu', async () => {
    const modalKey = Symbol('modal')
    const { popup } = await mountOpenPopup({ overlayKey: modalKey })

    registerOverlay(modalKey)
    registerOverlay()

    expect(popup.isInCurrentOverlay.value).toBe(false)
  })
})
