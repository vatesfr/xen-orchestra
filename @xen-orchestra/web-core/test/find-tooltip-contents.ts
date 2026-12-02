import { useTooltipStore } from '@core/stores/tooltip.store.ts'

export function findTooltipContents() {
  return useTooltipStore().tooltips.map(tooltip => tooltip.options.content)
}
