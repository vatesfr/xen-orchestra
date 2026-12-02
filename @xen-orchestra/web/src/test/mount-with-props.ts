import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { flushPromises, mount, type MountingOptions } from '@vue/test-utils'
import type { Component } from 'vue'

type MountWithPropsOptions = Pick<MountingOptions<unknown>, 'attachTo'>

/** Mounts `component` on `props` with the global test config, for a shared helper taking any component. */
export function mountWithProps(
  component: Component,
  props: Record<string, unknown>,
  { attachTo }: MountWithPropsOptions = {}
) {
  return mount(component, { props, global: createGlobalTestConfig(), attachTo })
}

// A drawer or a form loads its options and runs its watchers asynchronously once mounted
export async function mountSettled(
  component: Component,
  props: Record<string, unknown> = {},
  options: MountWithPropsOptions = {}
) {
  const wrapper = mountWithProps(component, props, options)
  await flushPromises()

  return wrapper
}
