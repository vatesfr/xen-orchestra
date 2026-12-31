# LinearChart component

```vue
<template>
  <VtsLinearChart :data :value-formatter="customValueFormatter" />
</template>

<script lang="ts" setup>
import type { LinearChartData } from '@core/types/chart'
import VstLinearChart from '@core/components/linear-chart/VtsLinearChart.vue'

const data: LinearChartData = [
  {
    label: 'First series',
    data: [
      { timestamp: 1670478371123, value: 1234 },
      { timestamp: 1670478519751, value: 1234 },
    ],
  },
  {
    label: 'Second series',
    data: [
      { timestamp: 1670478519751, value: 1234 },
      { timestamp: 167047555000, value: 1234 },
    ],
  },
]

const customValueFormatter = (value: number) => {
  return `${value} (Doubled: ${value * 2})`
}
</script>
```

## Compact variant

Small variant for the side panel cards: no time axis, horizontal gridlines on the quarters of `maxValue`, which is the
only labeled value with 0, and a legend with the latest value of each series. The first series is solid, the next ones
dashed. `live` marks the end of the first series with a dot while it is still being drawn.

```vue
<template>
  <VtsLinearChart compact :live="isRunning" :data :max-value="200" :value-formatter="formatSpeed" />
</template>
```
