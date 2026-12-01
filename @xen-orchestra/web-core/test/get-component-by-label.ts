import type { BaseWrapper } from '@vue/test-utils'

/**
 * Among the rendered `components` (`wrapper.findAllComponents(UiRadioButton)`…), the one whose text is `label`, to
 * read the props the code under test sets on it. Throws when there is none.
 */
export function getComponentByLabel<TWrapper extends Pick<BaseWrapper<Node>, 'text'>>(
  components: TWrapper[],
  label: string
) {
  const component = components.find(candidate => candidate.text() === label)

  if (component === undefined) {
    throw new Error(`No component labeled "${label}"`)
  }

  return component
}
