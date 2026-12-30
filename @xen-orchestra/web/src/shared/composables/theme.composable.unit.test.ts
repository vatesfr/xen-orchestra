import { useTheme } from '@/shared/composables/theme.composable.ts'
import { mountComposable } from '@/test/mount-composable.ts'

afterEach(() => {
  vi.restoreAllMocks()
  document.cookie = 'theme=; path=/; max-age=0'
})

it('stores the selected theme in a cookie which outlives the browser session', () => {
  const setCookie = vi.spyOn(document, 'cookie', 'set')
  const { wrapper } = mountComposable(() => useTheme())

  wrapper.vm.currentTheme = 'nord'

  expect(wrapper.vm.currentTheme).toBe('nord')
  expect(setCookie).toHaveBeenCalledExactlyOnceWith(expect.stringMatching(/^theme=nord;.*Max-Age=31536000/))
})
