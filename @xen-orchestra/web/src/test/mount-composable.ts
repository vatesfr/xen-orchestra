import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { mountComposable as mountCoreComposable } from '@core-test/mount-composable.ts'
import { reactive } from 'vue'
import { useI18n } from 'vue-i18n'

export type MountComposableOptions = NonNullable<Parameters<typeof createGlobalTestConfig>[0]>

/**
 * The web-core `mountComposable`, on the XO 6 global test config.
 */
export function mountComposable<TResult extends Record<string, unknown>>(
  composable: () => TResult,
  globalOptions: MountComposableOptions = {}
) {
  return mountCoreComposable(composable, createGlobalTestConfig(globalOptions))
}

// The expected labels and formatted values of a composable test are built with the `t` and `locale` of the mounted component (see testing-composables.md)
export function withI18n<TResult extends Record<string, unknown>>(composable: () => TResult) {
  return () => {
    const { t, locale } = useI18n()

    return { ...composable(), t, locale }
  }
}

export function mountComposableWithI18n<TResult extends Record<string, unknown>>(
  composable: () => TResult,
  options?: MountComposableOptions
) {
  return mountComposable(withI18n(composable), options).wrapper.vm
}

// A form composable, handed its form data reactive as the form owning it does; its other arguments go through `useForm`.
// The result also holds that reactive `formData`, for the composables which do not return it.
export function mountFormComposable<TFormData extends object, TResult extends Record<string, unknown>>(
  useForm: (formData: TFormData) => TResult,
  formData: TFormData
) {
  return mountComposableWithI18n(() => {
    const data = reactive(formData) as TFormData

    return { formData: data, ...useForm(data) }
  })
}

// A form composable owning its form data, with `formData` typed in, as a user filling the form would
export function mountFilledFormComposable<TResult extends { formData: object }>(
  useForm: () => TResult,
  formData: Partial<TResult['formData']> = {}
) {
  const result = mountComposableWithI18n(useForm)

  Object.assign(result.formData, formData)

  return result
}
