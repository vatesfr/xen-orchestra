# Restricted Directive

Marks an action the user has no permission to run.

When its value is `true`, the element:

- keeps the keyboard focus, but is announced as disabled (`aria-disabled="true"`)
- ignores clicks
- shows a "Permission required" tooltip on hover and on keyboard focus, in place of any other tooltip it has

The directive adds no style. The component that uses it styles its restricted state.

## Usage

Use the directive inside a component, on the native element that runs the action.

Do not use it on a component. Give the component a `restricted` prop, and let it apply the directive to its own element:

```vue
<template>
  <button v-restricted="restricted" type="button">
    <slot />
  </button>
</template>

<script lang="ts" setup>
import { vRestricted } from '@core/directives/restricted.directive.ts'

const { restricted } = defineProps<{
  restricted?: boolean
}>()
</script>
```
