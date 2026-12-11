import { usePreventUnload } from '@core/composables/prevent-unload.composable.ts'
import { isUnloadPrevented } from '@core-test/is-unload-prevented.ts'
import { mountComposable } from '@core-test/mount-composable.ts'
import { nextTick, ref } from 'vue'

function mountPreventUnload(shouldPrevent: boolean) {
  const isPrevented = ref(shouldPrevent)
  const { wrapper } = mountComposable(() => {
    usePreventUnload(isPrevented)

    return {}
  })

  return { isPrevented, wrapper }
}

describe('usePreventUnload', () => {
  it.each([
    ['prevents the page from unloading while asked to', true],
    ['lets the page unload while not asked to', false],
  ])('%s', (_, shouldPrevent) => {
    mountPreventUnload(shouldPrevent)

    expect(isUnloadPrevented()).toBe(shouldPrevent)
  })

  it.each([
    ['starts preventing the unload once asked to', false],
    ['stops preventing the unload once no longer asked to', true],
  ])('%s', async (_, shouldPrevent) => {
    const { isPrevented } = mountPreventUnload(shouldPrevent)

    isPrevented.value = !shouldPrevent
    await nextTick()

    expect(isUnloadPrevented()).toBe(!shouldPrevent)
  })

  it('adds no unload listener while not asked to', () => {
    const addEventListener = vi.spyOn(window, 'addEventListener')
    onTestFinished(() => addEventListener.mockRestore())

    mountPreventUnload(false)

    expect(addEventListener.mock.calls.some(([type]) => type === 'beforeunload')).toBe(false)
  })

  it('lets the page unload once its component is gone', () => {
    const { wrapper } = mountPreventUnload(true)

    wrapper.unmount()

    expect(isUnloadPrevented()).toBe(false)
  })
})
