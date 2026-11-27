import VtsOverlayCancelButton from '@core/components/overlay/VtsOverlayCancelButton.vue'
import VtsRequiredHint from '@core/components/required-hint/VtsRequiredHint.vue'
import { getFieldMessage } from '@core-test/find-input-labels.ts'
import { clickButton, findButtonLabels } from '@core-test/get-button.ts'
import { t } from '@core-test/i18n.ts'
import { submitForm } from '@core-test/submit-form.ts'
import type { VueWrapper } from '@vue/test-utils'

type MountDrawer = () => VueWrapper | Promise<VueWrapper>

type ReadStep = (wrapper: VueWrapper) => unknown

export async function cancelDrawer(wrapper: VueWrapper) {
  await wrapper.getComponent(VtsOverlayCancelButton).trigger('click')
}

export function findDrawerButtonLabels(wrapper: VueWrapper) {
  return findButtonLabels(wrapper, '.ui-drawer .buttons button')
}

export function itTellsRequiredFields(mountDrawer: MountDrawer) {
  it('tells which fields are required', async () => {
    expect((await mountDrawer()).findComponent(VtsRequiredHint).exists()).toBe(true)
  })
}

export function itCancelsFromCancelButton(mountDrawer: MountDrawer) {
  it('cancels from the cancel button', async () => {
    const wrapper = await mountDrawer()

    await cancelDrawer(wrapper)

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

export function itGoesBackToStep(name: string, mountAtStep: MountDrawer, readStep: ReadStep, previousStep: unknown) {
  it(name, async () => {
    const wrapper = await mountAtStep()

    await clickButton(wrapper, t('action:back'))

    expect(readStep(wrapper)).toEqual(previousStep)
    expect(wrapper.emitted('cancel')).toBeUndefined()
  })
}
