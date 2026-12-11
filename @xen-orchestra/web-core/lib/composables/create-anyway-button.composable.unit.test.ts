import type { ButtonAccent } from '@core/components/ui/button/UiButton.vue'
import { useCreateAnywayButton } from '@core/composables/create-anyway-button.composable.ts'
import { t } from '@core-test/i18n.ts'
import { mountComposable } from '@core-test/mount-composable.ts'
import { nextTick, ref } from 'vue'

function mountCreateAnywayButton(hasWarnings = ref(false), defaultAccent?: ButtonAccent) {
  return mountComposable(() => useCreateAnywayButton(hasWarnings, defaultAccent)).wrapper
}

describe('label', () => {
  it('creates by default', () => {
    expect(mountCreateAnywayButton().vm.label).toBe(t('action:create'))
  })

  it('creates anyway when a warning is displayed', () => {
    expect(mountCreateAnywayButton(ref(true)).vm.label).toBe(t('action:create-anyway'))
  })
})

describe('accent', () => {
  it('leaves the default accent of the button by default', () => {
    expect(mountCreateAnywayButton().vm.accent).toBeUndefined()
  })

  it('is the given default accent while no warning is displayed', () => {
    expect(mountCreateAnywayButton(ref(false), 'brand').vm.accent).toBe('brand')
  })

  it('is warning when a warning is displayed', () => {
    expect(mountCreateAnywayButton(ref(true), 'brand').vm.accent).toBe('warning')
  })
})

it('follows the warnings as they come and go', async () => {
  const hasWarnings = ref(false)
  const wrapper = mountCreateAnywayButton(hasWarnings)

  hasWarnings.value = true
  await nextTick()

  expect(wrapper.vm.label).toBe(t('action:create-anyway'))
  expect(wrapper.vm.accent).toBe('warning')

  hasWarnings.value = false
  await nextTick()

  expect(wrapper.vm.label).toBe(t('action:create'))
  expect(wrapper.vm.accent).toBeUndefined()
})
