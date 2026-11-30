import VtsOverlayCancelButton from '@core/components/overlay/VtsOverlayCancelButton.vue'
import VtsRequiredHint from '@core/components/required-hint/VtsRequiredHint.vue'
import { getFieldMessage } from '@core-test/find-input-labels.ts'
import { clickButton, findButtonLabels } from '@core-test/get-button.ts'
import { t } from '@core-test/i18n.ts'
import { submitForm, submitFormForErrors } from '@core-test/submit-form.ts'
import type { VueWrapper } from '@vue/test-utils'

type MountDrawer = () => VueWrapper | Promise<VueWrapper>

type ReadStep = (wrapper: VueWrapper) => unknown

function findDrawerButtonLabels(wrapper: VueWrapper) {
  return findButtonLabels(wrapper, '.ui-drawer .buttons button')
}

export function itOffersDrawerButtons(name: string, mountDrawer: MountDrawer, buttons: string[]) {
  it(name, async () => {
    expect(findDrawerButtonLabels(await mountDrawer())).toEqual(buttons)
  })
}

export function itTellsRequiredFields(mountDrawer: MountDrawer) {
  it('tells which fields are required', async () => {
    expect((await mountDrawer()).findComponent(VtsRequiredHint).exists()).toBe(true)
  })
}

export function itCancelsFromCancelButton(mountDrawer: MountDrawer) {
  it('cancels from the cancel button', async () => {
    const wrapper = await mountDrawer()

    await wrapper.getComponent(VtsOverlayCancelButton).trigger('click')

    expect(wrapper.emitted('cancel')).toHaveLength(1)
    expect(wrapper.emitted('confirm')).toBeUndefined()
  })
}

// `mountFilled` mounts the drawer with its fields filled in, ready to be submitted
export function itConfirms(name: string, mountFilled: MountDrawer, payload: unknown) {
  it(name, async () => {
    const wrapper = await mountFilled()

    await submitForm(wrapper)

    expect(wrapper.emitted('confirm')).toEqual([[payload]])
  })
}

// For a drawer whose last step only confirms once submitted: `mountAtLastStep` mounts it on that step
export function itConfirmsOnceSubmitted(name: string, mountAtLastStep: MountDrawer, payload: unknown) {
  it('does not confirm before it is submitted', async () => {
    expect((await mountAtLastStep()).emitted('confirm')).toBeUndefined()
  })

  itConfirms(name, mountAtLastStep, payload)
}

// `messages` is the message each field shows once submitted, by its label
export function itDoesNotConfirm(name: string, mountInvalid: MountDrawer, messages: Record<string, unknown> = {}) {
  it(name, async () => {
    const wrapper = await mountInvalid()

    await submitForm(wrapper)

    expect(wrapper.emitted('confirm')).toBeUndefined()
    expect(Object.fromEntries(Object.keys(messages).map(label => [label, getFieldMessage(wrapper, label)]))).toEqual(
      messages
    )
  })
}

// `mountInvalid` mounts a drawer whose form misses `count` required fields: submitted, it lists them in its
// `VtsFormErrorSummary` instead of confirming
export function itListsMissingFields(mountInvalid: MountDrawer, count: number) {
  it('lists the missing fields instead of confirming', async () => {
    const wrapper = await mountInvalid()

    expect(await submitFormForErrors(wrapper)).toHaveLength(count)
    expect(wrapper.emitted('confirm')).toBeUndefined()
  })
}

// For a drawer of several steps: `readStep` reads the step it shows, `step` is what it reads once `mountAtStep` resolves,
// `buttons` the labels of the buttons the drawer offers there
export function itShowsStep(
  name: string,
  mountAtStep: MountDrawer,
  readStep: ReadStep,
  { step, buttons }: { step: unknown; buttons: string[] }
) {
  it(name, async () => {
    const wrapper = await mountAtStep()

    expect(readStep(wrapper)).toEqual(step)
    expect(findDrawerButtonLabels(wrapper)).toEqual(buttons)
  })
}

// After `act`, the drawer mounted by `mountAtStep` shows `step` (the same step or another one), without emitting
// `notEmitted`
function itEndsOnStep(
  name: string,
  {
    mountAtStep,
    readStep,
    act,
  }: { mountAtStep: MountDrawer; readStep: ReadStep; act: (wrapper: VueWrapper) => Promise<void> },
  { step, notEmitted }: { step: unknown; notEmitted: 'cancel' | 'confirm' }
) {
  it(name, async () => {
    const wrapper = await mountAtStep()

    await act(wrapper)

    expect(readStep(wrapper)).toEqual(step)
    expect(wrapper.emitted(notEmitted)).toBeUndefined()
  })
}

export function itStaysOnStepWhenInvalid(name: string, mountAtStep: MountDrawer, readStep: ReadStep, step: unknown) {
  itEndsOnStep(name, { mountAtStep, readStep, act: submitForm }, { step, notEmitted: 'confirm' })
}

export function itGoesBackToStep(name: string, mountAtStep: MountDrawer, readStep: ReadStep, previousStep: unknown) {
  itEndsOnStep(
    name,
    { mountAtStep, readStep, act: wrapper => clickButton(wrapper, t('action:back')) },
    { step: previousStep, notEmitted: 'cancel' }
  )
}

// The first step of a drawer of several steps, which `readStep` reads as `step` once `mountDrawer` resolves
export function itIsFirstStep(mountDrawer: MountDrawer, readStep: ReadStep, step: unknown) {
  itShowsStep('is the first step, offering to cancel or to continue', mountDrawer, readStep, {
    step,
    buttons: [t('cancel'), t('action:continue')],
  })

  itCancelsFromCancelButton(mountDrawer)

  itStaysOnStepWhenInvalid('stays on the first step when it is submitted while invalid', mountDrawer, readStep, step)
}

// A step reached from a valid `previousStep`, which `readStep` reads as `step` once `mountAtStep` resolves; `nextButton`
// is the label of the button that submits it
export function itFollowsPreviousStep(
  mountAtStep: MountDrawer,
  readStep: ReadStep,
  { step, previousStep, nextButton }: { step: unknown; previousStep: unknown; nextButton: string }
) {
  itShowsStep('follows a valid previous step, offering to go back or to go on', mountAtStep, readStep, {
    step,
    buttons: [t('action:back'), nextButton],
  })

  itGoesBackToStep('goes back to the previous step, without cancelling', mountAtStep, readStep, previousStep)
}
