import type { BaseWrapper } from '@vue/test-utils'

/**
 * Among the rendered `components` (`wrapper.findAllComponents(UiRadioButton)`…), the one whose text is `label`, to
 * read the props the code under test sets on it. Throws when there is none. `readLabel` reads the label of a component
 * whose text holds more than it (default: its whole text).
 */
export function getComponentByLabel<TWrapper extends Pick<BaseWrapper<Node>, 'text'>>(
  components: TWrapper[],
  label: string,
  readLabel: (component: TWrapper) => string = component => component.text()
) {
  const component = components.find(candidate => readLabel(candidate) === label)

  if (component === undefined) {
    throw new Error(`No component labeled "${label}"`)
  }

  return component
}
