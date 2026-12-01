# Composables (XO 6)

The shared rules — mounting in a Vue context, reactivity, a returned function calling `useI18n` — are in [Testing composables](../../../web-core/docs/tests/testing-composables.md). XO 6 mounts with the helpers of `src/test/mount-composable.ts`, which run the web-core `mountComposable` with the XO 6 `createGlobalTestConfig()`: the real `vue-i18n` instance, the app form validation messages, a fresh Pinia and a router.

`mountComposableWithI18n` mounts the composable, spreads its result, adds the `t` and the `locale` of the mounted component and returns `wrapper.vm`:

```typescript
import { mountComposableWithI18n } from '@/test/mount-composable.ts'

const result = mountComposableWithI18n(() => useXoVmUtils(createVm({ power_state: VM_POWER_STATE.RUNNING })))

expect(result.powerState.icon).toBe('status:running-circle')
expect(result.powerState.text).toBe(result.t('vm:status:running'))
```

`mountComposable` does the same without `t` and returns `{ wrapper }`, for a test that needs neither the translation nor a returned object spread.

`mountComposable` and `mountComposableWithI18n` take the options of `createGlobalTestConfig()` as a second argument, e.g. `{ router }` for a composable that navigates (build it with `createTestRouter()` and assert on `router.currentRoute.value`), or `{ provide }` for a composable injecting what a parent component provides.

A test with its own mount (`mountComposableUnderNewVmForm`, `mountOnV2vWizard`, `mountWithSetupResult`…) wraps the composable in `withI18n(composable)` to get the same `t` and `locale`, instead of calling `useI18n()` itself.

`mountFormComposable(useForm, formData)` mounts a form composable with `mountComposableWithI18n`, handing it its form data made reactive, as the form owning it does. Its other arguments go through `useForm`: `data => useBackupJobTransferForm(data, ref(isIncremental), ref(isMirror))`. Its result also holds the reactive `formData`, for a composable that does not return it. `mountFormComponent(useForm, formData, render, { attachTo })` (`mount-with-setup.ts`) does the same for a component rendered from the form, a form step for example, and returns `{ wrapper, data }`. A form composable owning its form data is mounted with `mountFilledFormComposable(useForm, formData?)`, which types `formData` into it once mounted.

A form composable checks its `validate` cases with `itIsValid` / `itIsInvalid`, its label getters with `itLabels`, its `reset` with `itResets` and a `buildPayload` that delegates to a payload util with `itBuildsPayload` (`form-cases.ts`, see [Shared test cases](./helpers.md#shared-test-cases)).
