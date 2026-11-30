import { createV2vLaunchSettings } from '@/test/create-v2v-launch.ts'
import { itIsInvalid, itIsValid } from '@/test/form-cases.ts'
import { requiredMessage } from '@/test/form-messages.ts'
import { t } from '@/test/i18n.ts'
import { mountV2vLaunchForm } from '@/test/mount-v2v-launch-form.ts'
import { dangerMessage } from '@core-test/field-messages.ts'

// A cleared number input gives an empty string, whatever the type of its model
const EMPTY_INPUT = '' as unknown as number

describe('formData', () => {
  it('starts stopping the source VMs and on the first error, two VMs at a time, without docking nor starting them', () => {
    expect(mountV2vLaunchForm().formData).toEqual(createV2vLaunchSettings())
  })
})

it.each([
  { bindings: 'stopSourceCheckboxBindings', labelKey: 'v2v:stop-source-vm', infoKey: 'v2v:stop-source-vm-info' },
  { bindings: 'dockingCheckboxBindings', labelKey: 'v2v:docking-vm', infoKey: 'v2v:docking-vm-info' },
  {
    bindings: 'startVmCheckboxBindings',
    labelKey: 'v2v:start-vm-on-xcp-ng',
    infoKey: 'v2v:start-vm-on-xcp-ng-info',
  },
  { bindings: 'stopOnErrorCheckboxBindings', labelKey: 'stop-on-error', infoKey: 'v2v:stop-on-error-info' },
] as const)('labels the $bindings checkbox and tells what it does', ({ bindings, labelKey, infoKey }) => {
  const form = mountV2vLaunchForm()

  expect(form[bindings]).toMatchObject({ label: form.t(labelKey), info: form.t(infoKey) })
})

describe('concurrencyInputBindings', () => {
  it('labels the concurrency, required', () => {
    const form = mountV2vLaunchForm()

    expect(form.concurrencyInputBindings).toMatchObject({ label: form.t('concurrent-vms'), required: true })
  })
})

describe('validate', () => {
  itIsInvalid([
    ...[0, 9].map(concurrency => ({
      name: `reports a concurrency of ${concurrency} as out of the 1 to 8 range`,
      mountForm: () => mountV2vLaunchForm({ concurrency }),
      errors: { concurrencyInputBindings: dangerMessage(t('form:warning:out-of-range', { min: 1, max: 8 })) },
    })),
    {
      name: 'reports a concurrency that is not an integer',
      mountForm: () => mountV2vLaunchForm({ concurrency: 1.5 }),
      errors: { concurrencyInputBindings: dangerMessage(t('form:error:integer')) },
    },
    {
      name: 'reports a missing concurrency',
      mountForm: () => mountV2vLaunchForm({ concurrency: EMPTY_INPUT }),
      errors: { concurrencyInputBindings: requiredMessage() },
    },
  ])

  itIsValid(
    [1, 8].map(concurrency => ({
      name: `accepts a concurrency of ${concurrency}`,
      mountForm: () => mountV2vLaunchForm({ concurrency }),
      withoutErrors: ['concurrencyInputBindings' as const],
    }))
  )
})
