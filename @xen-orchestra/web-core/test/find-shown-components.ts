import type { VueWrapper } from '@vue/test-utils'
import type { Component } from 'vue'

// The components of the list the wrapper renders, in the order of the list: which of several alternatives is shown
export function findShownComponents<TComponent extends Component>(
  wrapper: Pick<VueWrapper, 'findComponent'>,
  components: TComponent[]
): TComponent[] {
  return components.filter(component => wrapper.findComponent(component).exists())
}

// The name of each component of `components` the wrapper renders, in the order of `components`, such as the steps of
// a drawer
export function findShownComponentNames<TName extends string>(
  wrapper: Pick<VueWrapper, 'findComponent'>,
  components: Record<TName, Component>
) {
  return (Object.keys(components) as TName[]).filter(name => wrapper.findComponent(components[name]).exists())
}
