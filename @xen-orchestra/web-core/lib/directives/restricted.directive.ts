import { parseTooltipOptions } from '@core/directives/tooltip.directive.ts'
import i18n from '@core/i18n.ts'
import { TOOLTIP_FOCUS_EVENTS, TOOLTIP_HOVER_EVENTS, useTooltipStore } from '@core/stores/tooltip.store.ts'
import type { Directive } from 'vue'

const tooltipKeys = new WeakMap<HTMLElement, string>()

const blockClick = (event: Event) => {
  event.preventDefault()
  event.stopImmediatePropagation()
}

const restrict = (target: HTMLElement) => {
  if (tooltipKeys.has(target)) {
    return
  }

  target.setAttribute('aria-disabled', 'true')
  target.addEventListener('click', blockClick, { capture: true })

  const tooltipKey = useTooltipStore().register({
    target,
    options: parseTooltipOptions(i18n.global.t('permission-required')),
    events: [TOOLTIP_HOVER_EVENTS, TOOLTIP_FOCUS_EVENTS],
    isPrioritized: true,
  })

  tooltipKeys.set(target, tooltipKey)
}

const unrestrict = (target: HTMLElement) => {
  const tooltipKey = tooltipKeys.get(target)

  if (tooltipKey === undefined) {
    return
  }

  target.removeAttribute('aria-disabled')
  target.removeEventListener('click', blockClick, { capture: true })
  useTooltipStore().unregister(tooltipKey)
  tooltipKeys.delete(target)
}

const applyRestriction = (target: HTMLElement, isRestricted: boolean) => {
  if (isRestricted) {
    restrict(target)

    return
  }

  unrestrict(target)
}

export const vRestricted: Directive<HTMLElement, boolean> = {
  mounted(target, binding) {
    applyRestriction(target, binding.value)
  },
  updated(target, binding) {
    applyRestriction(target, binding.value)
  },
  beforeUnmount(target) {
    unrestrict(target)
  },
}
