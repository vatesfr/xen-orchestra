import { toNamedRows } from '@core-test/named-rows.ts'
import { nextTick } from 'vue'

type ValidatedForm = { validate: () => Promise<boolean> }

// The bindings of a form: its `bindings` member, or the form itself for a form returning each binding apart
type FormBindings<TForm> = TForm extends { bindings: infer TBindings } ? TBindings : TForm

// The error each binding of `bindingNames` shows
function findErrors<TForm extends object>(form: TForm, bindingNames: (keyof FormBindings<TForm>)[]) {
  const bindings = ('bindings' in form ? form.bindings : form) as Record<keyof FormBindings<TForm>, { error?: unknown }>

  return bindingNames.map(bindingName => bindings[bindingName].error)
}

type FormCase<TForm extends ValidatedForm> = {
  name: string
  // Sets up the case, then mounts the form composable
  mountForm: () => TForm | Promise<TForm>
}

type ValidCase<TForm extends ValidatedForm> = FormCase<TForm> & {
  // The bindings showing no error once the form is validated
  withoutErrors?: (keyof FormBindings<TForm>)[]
}

type InvalidCase<TForm extends ValidatedForm> = FormCase<TForm> & {
  // The message each binding shows once the form is validated, keyed by binding
  errors: Partial<Record<keyof FormBindings<TForm>, unknown>>
}

// Registers one test per case where a form composable is valid: `validate` resolves `true`, and no binding of
// `withoutErrors` shows an error
export function itIsValid<TForm extends ValidatedForm>(cases: ValidCase<TForm>[]) {
  it.each(toNamedRows(cases))('%s', async (_, { mountForm, withoutErrors = [] }) => {
    const form = await mountForm()

    expect(await form.validate()).toBe(true)
    expect(findErrors(form, withoutErrors)).toEqual(withoutErrors.map(() => undefined))
  })
}

// Registers one test per case where a form composable is invalid: `validate` resolves `false`, and each binding of
// `errors` shows its message
export function itIsInvalid<TForm extends ValidatedForm>(cases: InvalidCase<TForm>[]) {
  it.each(toNamedRows(cases))('%s', async (_, { mountForm, errors }) => {
    const form = await mountForm()

    expect(await form.validate()).toBe(false)
    expect(findErrors(form, Object.keys(errors) as (keyof FormBindings<TForm>)[])).toEqual(Object.values(errors))
  })
}

// Registers one test per value a label getter of a composable labels, each expecting its label: `getLabel` calls the
// getter on the mounted composable, `labels` lists each value with its label
export function itLabels<TResult, TValue>(
  mount: () => TResult,
  getLabel: (result: TResult, value: TValue) => string,
  labels: [value: TValue, label: string][]
) {
  it.each(labels)('labels %j as %s', (value, label) => {
    expect(getLabel(mount(), value)).toBe(label)
  })
}

type ResettableForm = ValidatedForm & { formData: object; reset: () => void }

// Registers the test of the `reset` of a form composable: mounted by `mountForm`, validated, then edited with `edit`,
// the form reset is back to `formData`, and no binding of `clearedErrors` shows an error any more
export function itResets<TForm extends ResettableForm>(
  name: string,
  {
    mountForm,
    edit = {},
    formData,
    clearedErrors,
  }: {
    mountForm: () => TForm
    edit?: Partial<TForm['formData']>
    formData: TForm['formData']
    clearedErrors: (keyof FormBindings<TForm>)[]
  }
) {
  it(name, async () => {
    const form = mountForm()
    await form.validate()
    Object.assign(form.formData, edit)

    form.reset()
    await nextTick()

    expect(form.formData).toEqual(formData)
    expect(findErrors(form, clearedErrors)).toEqual(clearedErrors.map(() => undefined))
  })
}

// Registers the test of the `buildPayload` of a form composable that delegates to a payload builder: mounted by
// `mountForm`, the form builds the payload `buildFormPayload` builds from its form data, the builder having tests
// of its own
export function itBuildsPayload<TForm extends { formData: object; buildPayload: () => unknown }>(
  mountForm: () => TForm,
  buildFormPayload: (formData: TForm['formData']) => unknown
) {
  it('builds its payload from its form data', () => {
    const form = mountForm()

    expect(form.buildPayload()).toEqual(buildFormPayload(form.formData))
  })
}
