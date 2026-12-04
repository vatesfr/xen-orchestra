import type { TooltipOptions } from '@core/stores/tooltip.store.ts'
import { TOOLTIP_FOCUS_EVENTS, TOOLTIP_HOVER_EVENTS, useTooltipStore } from '@core/stores/tooltip.store.ts'
import { isObject } from 'lodash-es'
import type { Options } from 'placement.js'
import type { Directive } from 'vue'

export type TooltipDirectiveContent = undefined | boolean | string

type TooltipDirectiveOptions =
  | TooltipDirectiveContent
  | {
      content?: TooltipDirectiveContent
      placement?: Options['placement']
      selector?: string
      vertical?: boolean
    }

export const parseTooltipOptions = (options: TooltipDirectiveOptions): TooltipOptions => {
  const {
    placement,
    content,
    selector,
    vertical = false,
  } = isObject(options) ? options : { placement: undefined, content: options, selector: undefined, vertical: false }

  return {
    placement,
    content,
    selector,
    vertical,
  }
}

const tooltipKeys = new WeakMap<HTMLElement, string>()

const unregisterTooltip = (target: HTMLElement) => {
  const tooltipKey = tooltipKeys.get(target)

  if (tooltipKey === undefined) {
    return
  }

  useTooltipStore().unregister(tooltipKey)
  tooltipKeys.delete(target)
}

export const vTooltip: Directive<HTMLElement, TooltipDirectiveOptions> = {
  mounted(target, binding) {
    unregisterTooltip(target)

    const tooltipKey = useTooltipStore().register({
      target,
      options: parseTooltipOptions(binding.value),
      events: [binding.modifiers.focus ? TOOLTIP_FOCUS_EVENTS : TOOLTIP_HOVER_EVENTS],
    })

    tooltipKeys.set(target, tooltipKey)
  },
  updated(target, binding) {
    const tooltipKey = tooltipKeys.get(target)

    if (tooltipKey === undefined) {
      return
    }

    useTooltipStore().updateOptions(tooltipKey, parseTooltipOptions(binding.value))
  },
  beforeUnmount(target) {
    unregisterTooltip(target)
  },
}
