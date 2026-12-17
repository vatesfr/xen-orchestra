import type { TooltipDirectiveContent } from '@core/directives/tooltip.directive.ts'
import { uniqueId } from '@core/utils/unique-id.util.ts'
import { useEventListener, type WindowEventName } from '@vueuse/core'
import { defineStore } from 'pinia'
import type { Options } from 'placement.js'
import { computed, type EffectScope, effectScope, ref } from 'vue'

export type TooltipOptions = {
  content: TooltipDirectiveContent
  placement: Options['placement']
  selector: string | undefined
  vertical: boolean
}

export type TooltipEvents = { on: WindowEventName; off: WindowEventName }

export type TooltipRegistration = {
  target: HTMLElement
  options: TooltipOptions
  events: TooltipEvents[]
  isPrioritized?: boolean
}

type Tooltip = {
  key: string
  target: HTMLElement
  options: TooltipOptions
  isPrioritized: boolean
}

export const TOOLTIP_HOVER_EVENTS: TooltipEvents = { on: 'mouseenter', off: 'mouseleave' }

export const TOOLTIP_FOCUS_EVENTS: TooltipEvents = { on: 'focusin', off: 'focusout' }

const isPointerFocus = (eventName: WindowEventName, target: HTMLElement) =>
  eventName === TOOLTIP_FOCUS_EVENTS.on && !target.matches(':focus-visible')

export const useTooltipStore = defineStore('tooltip', () => {
  const scopes = new Map<string, EffectScope>()
  const registeredTooltips = ref(new Map<string, Tooltip>())
  const activeKeys = ref(new Set<string>())

  const register = ({ target, options, events, isPrioritized = false }: TooltipRegistration) => {
    const key = uniqueId('tooltip-')
    const scope = effectScope()
    const activeOnEvents = new Set<WindowEventName>()

    scopes.set(key, scope)
    registeredTooltips.value.set(key, { key, target, options, isPrioritized })

    scope.run(() => {
      events.forEach(({ on, off }) => {
        useEventListener(target, on, () => {
          if (isPointerFocus(on, target)) {
            return
          }

          activeOnEvents.add(on)
          activeKeys.value.add(key)
        })

        useEventListener(target, off, () => {
          activeOnEvents.delete(on)

          if (activeOnEvents.size === 0) {
            activeKeys.value.delete(key)
          }
        })
      })
    })

    return key
  }

  const updateOptions = (key: string, options: TooltipOptions) => {
    const tooltip = registeredTooltips.value.get(key)

    if (tooltip === undefined) {
      return
    }

    tooltip.options = options
  }

  const unregister = (key: string) => {
    activeKeys.value.delete(key)
    registeredTooltips.value.delete(key)
    scopes.get(key)?.stop()
    scopes.delete(key)
  }

  const activeTooltips = computed(() =>
    Array.from(activeKeys.value)
      .map(key => registeredTooltips.value.get(key))
      .filter(tooltip => tooltip !== undefined)
  )

  const isOverridden = (tooltip: Tooltip) => {
    if (tooltip.isPrioritized) {
      return false
    }

    return activeTooltips.value.some(
      activeTooltip => activeTooltip.isPrioritized && activeTooltip.target === tooltip.target
    )
  }

  return {
    register,
    unregister,
    updateOptions,
    tooltips: computed(() => activeTooltips.value.filter(tooltip => !isOverridden(tooltip))),
  }
})
