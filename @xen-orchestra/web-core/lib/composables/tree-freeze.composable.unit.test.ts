import { useTreeFreeze } from '@core/composables/tree-freeze.composable.ts'
import { mountWithSetupResult } from '@core-test/mount-with-setup.ts'
import { flushPromises } from '@vue/test-utils'
import { h, ref, useTemplateRef } from 'vue'

async function mountTreeList() {
  const isMenuOpen = ref(false)
  const hasMenu = ref(true)
  const isBranchExpanded = ref(false)

  const { wrapper, result: isFrozen } = mountWithSetupResult(
    () => ({
      result: useTreeFreeze(useTemplateRef<HTMLElement>('list')),
      render: () =>
        h('ul', { ref: 'list' }, [
          h('li', [
            h('button', { 'aria-expanded': isBranchExpanded.value }, 'Toggle'),
            hasMenu.value
              ? h('button', { 'aria-haspopup': 'menu', 'aria-expanded': isMenuOpen.value }, 'Actions')
              : null,
          ]),
        ]),
    }),
    { attachTo: document.body }
  )

  await flushPromises()

  return { isFrozen, isMenuOpen, hasMenu, isBranchExpanded, list: wrapper.get('ul') }
}

describe('useTreeFreeze', () => {
  it('is not frozen by default', async () => {
    const { isFrozen } = await mountTreeList()

    expect(isFrozen.value).toBe(false)
  })

  it('is frozen while the pointer is over the list', async () => {
    const { isFrozen, list } = await mountTreeList()

    await list.trigger('pointerenter')
    expect(isFrozen.value).toBe(true)

    await list.trigger('pointerleave')
    expect(isFrozen.value).toBe(false)
  })

  it('is frozen while a menu of the list is open, even once the pointer left the list', async () => {
    const { isFrozen, isMenuOpen, list } = await mountTreeList()

    await list.trigger('pointerenter')
    isMenuOpen.value = true
    await flushPromises()
    await list.trigger('pointerleave')
    expect(isFrozen.value).toBe(true)

    isMenuOpen.value = false
    await flushPromises()
    expect(isFrozen.value).toBe(false)
  })

  it('is no longer frozen when the trigger of the open menu is removed', async () => {
    const { isFrozen, isMenuOpen, hasMenu } = await mountTreeList()

    isMenuOpen.value = true
    await flushPromises()
    hasMenu.value = false
    await flushPromises()

    expect(isFrozen.value).toBe(false)
  })

  it('is not frozen by an expanded element that does not open a menu', async () => {
    const { isFrozen, isBranchExpanded } = await mountTreeList()

    isBranchExpanded.value = true
    await flushPromises()

    expect(isFrozen.value).toBe(false)
  })
})
