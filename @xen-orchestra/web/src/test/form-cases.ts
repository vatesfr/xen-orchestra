import { toNamedRows } from '@core-test/named-rows.ts'
import { nextTick } from 'vue'

type ValidatedForm = { validate: () => Promise<boolean> }

// The bindings of a form: its `bindings` member, or the form itself for a form returning each binding apart
type FormBindings<TForm> = TForm extends { bindings: infer TBindings } ? TBindings : TForm

function getBindings<TForm extends object>(form: TForm) {
  return ('bindings' in form ? form.bindings : form) as Record<keyof FormBindings<TForm>, { error?: unknown }>
}

type ValidCase<TForm extends ValidatedForm = ValidatedForm> = {
  name: string
  // Sets up the case, then mounts the form composable
  mountForm: () => TForm | Promise<TForm>
}

type InvalidCase<TForm extends ValidatedForm> = ValidCase<TForm> & {
  // The message each binding shows once the form is validated, keyed by binding
  errors: Partial<Record<keyof FormBindings<TForm>, unknown>>
}

// Registers one test per case where a form composable is valid: `validate` resolves `true`
export function itIsValid(cases: ValidCase[]) {
  it.each(toNamedRows(cases))('%s', async (_, { mountForm }) => {
    const form = await mountForm()

    expect(await form.validate()).toBe(true)
  })
}

// Registers one test per case where a form composable is invalid: `validate` resolves `false`, and each binding of
// `errors` shows its message
export function itIsInvalid<TForm extends ValidatedForm>(cases: InvalidCase<TForm>[]) {
  it.each(toNamedRows(cases))('%s', async (_, { mountForm, errors }) => {
    const form = await mountForm()
    const bindings = getBindings(form) as Record<string, { error?: unknown }>

    expect(await form.validate()).toBe(false)

    for (const [binding, message] of Object.entries(errors)) {
      expect(bindings[binding].error).toEqual(message)
    }
  })
}

// Registers one test per value a label getter of a form composable labels, each expecting its label: `getLabel` calls
// the getter on the mounted form, `labels` lists each value with its label
export function itLabels<TForm, TValue>(
  mountForm: () => TForm,
  getLabel: (form: TForm, value: TValue) => string,
  labels: [value: TValue, label: string][]
) {
  it.each(labels)('labels %j as %s', (value, label) => {
    expect(getLabel(mountForm(), value)).toBe(label)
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
    const bindings = getBindings(form)
    await form.validate()
    Object.assign(form.formData, edit)

    form.reset()
    await nextTick()

    expect(form.formData).toEqual(formData)
    expect(clearedErrors.map(binding => bindings[binding].error)).toEqual(clearedErrors.map(() => undefined))
  })
}
