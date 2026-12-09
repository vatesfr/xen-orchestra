# Best practices

## JS/TS variables and props naming SHOULD be meaningful

- Avoid using a single letter or non-meaningful names for variables:

  ```ts
  // ❌ Bad
  const m = 'foo'
  ```

  ```ts
  // ✅ Good
  const message = 'foo'
  ```

- If the variable is an array of items, use plural for the variable naming:

  ```ts
  // ❌ Bad
  const vm: VM[] = []
  ```

  ```ts
  // ✅ Good
  const vms: VM[] = []
  ```

- When iterating over arrays, use a meaningful name for each item:

  ```ts
  // ❌ Bad
  vms.map(item => item.id)
  ```

  ```ts
  // ✅ Good
  vms.map(vm => vm.id)
  ```

- Computed properties SHOULD not be prefixed with `get`:

  ```ts
  // ❌ Bad
  const getVmIsRunning = computed(() => vm.running_state === 'running')
  ```

  ```ts
  // ✅ Good
  const isVmRunning = computed(() => vm.running_state === 'running')
  ```

- Names MUST NOT start with an underscore. A destructured prop renamed to free its name for a derived value
  MUST use the `raw` prefix:

  ```ts
  // ❌ Bad
  const { accent: _accent } = defineProps<{ accent: InputAccent }>()
  ```

  ```ts
  // ✅ Good
  const { accent: rawAccent } = defineProps<{ accent: InputAccent }>()

  const accent = computed(() => rawAccent)
  ```

## Code formatting

- Add blank lines between code blocks for better readability:

  ```ts
  // ❌ Bad
  const foo = doThis()
  if (!foo) {
    return 'that'
  }
  return bars.filter(bar => bar.do(foo))
  ```

  ```ts
  // ✅ Good
  const foo = doThis()

  if (!foo) {
    return 'that'
  }

  return bars.filter(bar => bar.do(foo))
  ```

- Always use brackets for code blocks:

  ```ts
  // ❌ Bad
  if (!foo) return 'that'
  ```

  ```ts
  // ✅ Good
  if (!foo) {
    return 'that'
  }
  ```

## Imports of TypeScript files MUST include the `.ts` extension

Enforced by the `import/extensions` ESLint rule.

❌ Bad

```ts
import { toVariants } from '@core/utils/to-variants.util'
import { useUiStore } from '@core/stores/ui.store'
```

✅ Good

```ts
import { toVariants } from '@core/utils/to-variants.util.ts'
import { useUiStore } from '@core/stores/ui.store.ts'
```

Barrel files are the exception — the import points to a directory, which resolves to its `index.ts`.
The rule only exempts the existing ones (web-core's packages and icons):

```ts
import { useJob } from '@core/packages/job'
import type { IconName } from '@core/icons'
```

Adding a barrel outside `@core/packages/*` or `@core/icons` requires extending
`pathGroupOverrides` in `.eslintrc.js`.

## Use "_early return_" pattern when possible

When possible, use "_early return_" pattern to improve readability and avoid unnecessary code nesting.

```ts
// ❌ Bad
if (vm !== undefined) {
  // Complex business logic here
  if (...) {
    // ...
  } else {
    if (...) {
      // ...
    }
  }
}
```

```ts
// ✅ Good
if (vm === undefined) {
  return
}

// Complex business logic here
if (...) {
  // ...
  return ...
}

if (...) {
  // ...
  return ...
}
```

## Component SHOULD use `defineProps()`, `defineEmits()`, `defineSlots()`, `defineModel()` macros whenever it's necessary

## Component SHOULD use props destructuring

As we are using Vue 3.5, you can use props destructuring:

```vue
<script setup lang="ts">
const { accent, label = 'foo' } = defineProps<{
  accent: 'success' | 'warning'
  label?: string
}>()
</script>
```

[See documentation](https://vuejs.org/guide/extras/reactivity-transform.html#reactive-props-destructure) for more information.

## Component and composables SHOULD use `useId()`

As we are using Vue 3.5, you can use `useId()` to help you generate IDs in components or composables. [See documentation](https://vuejs.org/api/composition-api-helpers.html#useid) for more information.

## Component SHOULD NOT use options API style for `slots`, `route`, `attrs`, etc.

❌ Bad

```vue
<template>
  <div class="ui-foobar">
    <div class="header" v-bind="$attrs">...</div>
  </div>
</template>

<script setup lang="ts">
defineOptions({ inheritAttrs: false })
</script>
```

✅ Good

```vue
<template>
  <div class="ui-foobar">
    <div class="header" v-bind="attrs">...</div>
  </div>
</template>

<script setup lang="ts">
import { useAttrs } from 'vue'

defineOptions({ inheritAttrs: false })

const attrs = useAttrs()
</script>
```

## Use slot + prop for better flexibility

Using slots with fallback to props helps to maintain flexibility: simple data can be passed as props, while slots allow injecting complex content (HTML, conditional logic, etc.) when needed, making components more versatile and reusable.

Take this example, where a component needs to display a child label component:

```vue
<template>
  <div>
    <slot name="label" />
    <!--  rest of the code  -->
  </div>
</template>
```

Most of the time you will want to specify which label to display, rather than having to explicitly use a Label component in the parent component. But in some cases you may want to retain some flexibility and use a the Label component with custom props configuration for example.

In this case, you can combine a slot and a prop as a fallback to handle all these cases.

The component would look like this:

```vue
<template>
  <div>
    <slot name="label">
      <UiLabel :label />
    </slot>
    <!--  rest of the code  -->
  </div>
</template>

<script setup lang="ts">
defineProps<{
  label?: string
}>()

defineSlots<{
  label?(): any
}>()
</script>
```

In this case, you can use the `label` prop for simple uses, and keep the flexibility of using the slot when needed, as the `UiLabel` component is overwritten when the slot is used.

## Component MUST use inline handler or inline function for event handling

To avoid possible side effects, use inline handlers or function, or call methods in inline handlers instead of using method handlers.

Here is an explanation on why we use this rule:

`@click="deleteMe"` is the equivalent of `@click="deleteMe($event)"` (or `@click="(event) => deleteMe(event)"`).

Let's take this code:

```vue
<template>
  <button @click="deleteMe">Delete</button>
  <button @click="deleteMe(true)">Force Delete</button>
</template>

<script lang="ts" setup>
function deleteMe(force?: boolean) {
  if (force) {
    // ...
  } else {
    // ...
  }
}
</script>
```

In this example, the first button will call `deleteMe(event)` and thus will always take the first condition path.

❌ Bad

```vue
<template>
  <div @click="doSomething" />
  <div @click="doSomething($event)" />
  <div @click="() => count++" />
</template>
```

✅ Good

```vue
<template>
  <div @click="doSomething()" />
  <div @click="value => doSomething(value)" />
  <div @click="count++" />
</template>
```

See also: [inline handlers](https://vuejs.org/guide/essentials/event-handling.html#inline-handlers) in Vue.js documentation.

## Component SHOULD NOT use functions in the template to compute states or values

If using functions in the template to compute states or values, it will be called on every render, which can lead to performance issues.

Use `computed` instead, which will cache the result, and only recompute when the dependencies change.

❌ Bad

```vue
<template>
  <UiButton :icon="getIcon(object.connected)" />
</template>

<script setup lang="ts">
function getIcon(connected) {
  return connected ? 'check' : 'close'
}
</script>
```

✅ Good

```vue
<template>
  <UiButton :icon="objectIcon" />
</template>

<script setup lang="ts">
import { computed } from 'vue'

const objectIcon = computed(() => (object.connected ? 'check' : 'close'))
</script>
```

If you find yourself using this kind of functions in the template, maybe it's a good sign that a refactoring is needed (i.e., extracting the logic in a subcomponent).

There are some exceptions, for example, when using `t()` for translations inside the template.

## Components SHOULD have a Story

> [!TIP]
> For now, stories are stored in
> `@xen-orchestra/lite/src/stories` and can only be written for XO Lite and XO Core components.

## Helpers and utilities SHOULD be used when necessary

Some common utilities are already available in the projects, so be sure to check if there is already a helper or utility that can be used before reinventing the wheel.

You'll find them in these directories:

- Web Core:
  - `@xen-orchestra/web-core/src/composables`
  - `@xen-orchestra/web-core/src/utils`
  - `@xen-orchestra/web-core/src/packages`
- XO 6:
  - `@xen-orchestra/web/src/composables`
  - `@xen-orchestra/web/src/utils`
- XO Lite:
  - `@xen-orchestra/lite/src/composables`

## VueUse SHOULD be used when necessary

If you don't find what you need in our helpers, [VueUse](https://vueuse.org) provides a lot of utilities for common use cases (e.g., accessing browser APIs, using local storage, etc.).

## Internal links SHOULD use named routes

When using internal links, e.g. with `<RouterLink>` or `<UiLink :to="<internal-link>">`, prefer using named routes instead of hardcoding the path. This improves maintainability and readability, especially when route paths change.

See [named routes documentation](https://router.vuejs.org/guide/essentials/named-routes.html#Named-Routes) for more information.

❌ Bad

```vue
<template>
  <UiLink :to="`/vm/${vm.id}/dashboard`">
    {{ t('dashboard') }}
  </UiLink>
</template>
```

✅ Good

```vue
<template>
  <UiLink :to="{ name: '/vm/[id]/dashboard', params: { id: vm.id } }">
    {{ t('dashboard') }}
  </UiLink>
</template>
```

## Route params MUST NOT be passed as `undefined`

When building a named route location for `<UiLink>`, `<RouterLink>`, or `router.push()`, Vue Router merges params with the active route. If a param value is `undefined`, the router reuses the current route’s param with the same name, which produces incorrect URLs.

Either use a computed to return `undefined` as the route (disabling the link while still showing the component), or guard the link with a `v-if` (hide the link entirely).

❌ Bad

```vue
<template>
  <UiLink :to="{ name: '/vdi/[id]/general', params: { id: vdi.$snapshot_of } }">
    {{ vdi.name_label }}
  </UiLink>
</template>
```

✅ Good

```vue
<template>
  <UiLink :to="vdiRoute">{{ vdi.name_label }}</UiLink>
</template

<script setup lang="ts">
import { computed } from 'vue'
import type { RouteLocationAsRelative } from 'vue-router'

const vdiRoute = computed<RouteLocationAsRelative | undefined>(() => {
  if (!vdi.$snapshot_of) {
    return undefined
  }

  return {
    name: '/vdi/[id]/general',
    params: { id: vdi.$snapshot_of },
  }
})
</script>
```

✅ Also good

```vue
<template>
  <UiLink v-if="vdi.$snapshot_of" :to="{ name: '/vdi/[id]/general', params: { id: vdi.$snapshot_of } }">
    {{ vdi.name_label }}
  </UiLink>
</template>
```

## Disabled form fields MUST explain why they are disabled

When a form field is disabled by a business rule (it depends on another field, an incompatibility, permissions, the state of a resource…), it MUST receive a `disabledReason` (prop or slot). The reason is displayed with a lock icon under the field messages.

Rule of thumb: if the user can act to unlock the field, or needs to understand why they can't, give a reason. If the field unlocks by itself (while data is loading or a form is being submitted), don't: the feedback belongs to the component that started the action.

This applies to every component that supports it: `VtsInputWrapper` (and the fields it wraps: `UiInput`, `VtsSelect`, `VtsNumberInput`, `VtsTagsInput`, `VtsTagSelect`, `UiQuerySearchBar`, `UiFileUploader`), `UiTextarea`, `UiCheckbox`, `UiRadioButton`, `UiRichCheckbox`, `UiRichRadioButton` and the checkbox / radio button groups.

- When a whole group is disabled, disable the group and give the reason to the group: it is displayed once under the group, not under each option.
- When only some options are disabled, disable them one by one and give each its own reason, displayed under the option.

❌ Bad

```vue
<UiCheckbox v-model="offlineBackup" accent="brand" :disabled="isMirror">
  {{ t('offline-backup') }}
</UiCheckbox>
```

✅ Good

```vue
<UiCheckbox
  v-model="offlineBackup"
  accent="brand"
  :disabled="isMirror"
  :disabled-reason="t('offline-backup-unavailable-for-mirror')"
>
  {{ t('offline-backup') }}
</UiCheckbox>
```
