import { useCreateAnywayButton } from '@core/composables/create-anyway-button.composable.ts'
import { t } from '@core-test/i18n.ts'
import { mountComposable } from '@core-test/mount-composable.ts'
import { nextTick, ref } from 'vue'

function mountCreateAnywayButton(hasWarningsOnly = ref(false)) {
  return mountComposable(() => useCreateAnywayButton(hasWarningsOnly)).wrapper
}

describe('label', () => {
  it('creates by default', () => {
    expect(mountCreateAnywayButton().vm.label).toBe(t('action:create'))
  })

  it('creates anyway when only warnings are displayed', () => {
    expect(mountCreateAnywayButton(ref(true)).vm.label).toBe(t('action:create-anyway'))
  })
})

describe('accent', () => {
  it('leaves the default accent of the button by default', () => {
    expect(mountCreateAnywayButton().vm.accent).toBeUndefined()
  })

  it('is warning when only warnings are displayed', () => {
    expect(mountCreateAnywayButton(ref(true)).vm.accent).toBe('warning')
  })
})

it('follows the warnings as they come and go', async () => {
  const hasWarningsOnly = ref(false)
  const wrapper = mountCreateAnywayButton(hasWarningsOnly)

  hasWarningsOnly.value = true
  await nextTick()

  expect(wrapper.vm.label).toBe(t('action:create-anyway'))
  expect(wrapper.vm.accent).toBe('warning')

  hasWarningsOnly.value = false
  await nextTick()

  expect(wrapper.vm.label).toBe(t('action:create'))
  expect(wrapper.vm.accent).toBeUndefined()
})
