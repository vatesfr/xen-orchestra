# KeyFigure component

A key figure (KPI): a label, a value already formatted by the caller, an optional unit and reference value, and
optional `icon` and `footnote` slots. It is the building block of dashboard tiles ("141 GiB / 400", "€11.73").

The value is a string the caller has formatted: the component does not guess whether it is money, bytes or a count.

```vue
<template>
  <UiCard>
    <UiCardTitle>{{ t('storage') }}</UiCardTitle>
    <VtsKeyFigure :label="t('used')" :value="141" unit="GiB" :reference="400" accent="neutral" size="medium">
      <template #footnote>{{ t('n-snapshots-kept', 1) }}</template>
    </VtsKeyFigure>
  </UiCard>
</template>

<script lang="ts" setup>
import VtsKeyFigure from '@core/components/key-figure/VtsKeyFigure.vue'
</script>
```

| Prop        | Type                                              | Notes                               |
| ----------- | ------------------------------------------------- | ----------------------------------- |
| `label`     | `string`                                          |                                     |
| `value`     | `string \| number`                                | rendered as is                      |
| `accent`    | `neutral \| info \| success \| warning \| danger` | colors the value and the icon       |
| `size`      | `small \| medium \| large`                        | `typo-h5`, `typo-h3`, `typo-h2`     |
| `unit`      | `string`                                          | optional, after the value           |
| `reference` | `string \| number`                                | optional, rendered as `/ reference` |

Slots: `icon` (before the value), `footnote` (secondary line under the value).
