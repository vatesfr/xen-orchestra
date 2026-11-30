import { clickButton } from '@core-test/get-button.ts'
import type { VueWrapper } from '@vue/test-utils'

// A click on the button named `label` emits `event` once, with `payload`
export function itEmitsOnClick(
  name: string,
  mount: () => VueWrapper | Promise<VueWrapper>,
  label: string,
  event: string,
  payload: unknown[] = []
) {
  it(name, async () => {
    const wrapper = await mount()

    await clickButton(wrapper, label)

    expect(wrapper.emitted(event)).toEqual([payload])
  })
}
