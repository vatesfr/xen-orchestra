import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import type { MountComposableOptions } from '@/test/mount-composable.ts'
import {
  mountComposableUnderSetup as mountCoreComposableUnderSetup,
  mountWithSetup as mountCoreWithSetup,
  mountWithSetupResult as mountCoreWithSetupResult,
} from '@core-test/mount-with-setup.ts'
import type { MountingOptions } from '@vue/test-utils'
import { reactive, type VNodeChild } from 'vue'

/**
 * The web-core `mountWithSetup`, on the XO 6 global test config.
 */
export function mountWithSetup(
  setup: () => () => VNodeChild,
  { attachTo }: Pick<MountingOptions<object>, 'attachTo'> = {}
) {
  return mountCoreWithSetup(setup, { global: createGlobalTestConfig(), attachTo })
}

/**
 * A component rendered from a form composable: `useForm` gets its form data made reactive, as the form owning
 * it does, and `render` renders the component from the form. Returns the mount and the form data it edits.
 */
export function mountFormComponent<TFormData extends object, TForm>(
  useForm: (formData: TFormData) => TForm,
  formData: TFormData,
  render: (form: TForm) => VNodeChild,
  options: Pick<MountingOptions<object>, 'attachTo'> = {}
) {
  const data = reactive(formData) as TFormData

  const wrapper = mountWithSetup(() => {
    const form = useForm(data)

    return () => render(form)
  }, options)

  return { wrapper, data }
}

/**
 * The web-core `mountWithSetupResult`, on the XO 6 global test config built from `options`.
 */
export function mountWithSetupResult<TResult>(
  setup: () => { result: TResult; render: () => VNodeChild },
  options: MountComposableOptions = {}
) {
  return mountCoreWithSetupResult(setup, { global: createGlobalTestConfig(options) })
}

/**
 * The web-core `mountComposableUnderSetup`, on the XO 6 global test config built from `options`.
 */
export function mountComposableUnderSetup<TProvided, TResult>(
  setup: () => TProvided,
  composable: (provided: TProvided) => TResult,
  options: MountComposableOptions = {}
) {
  return mountCoreComposableUnderSetup(setup, composable, { global: createGlobalTestConfig(options) })
}
