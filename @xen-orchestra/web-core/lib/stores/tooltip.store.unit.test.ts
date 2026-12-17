import { parseTooltipOptions } from '@core/directives/tooltip.directive.ts'
import {
  TOOLTIP_FOCUS_EVENTS,
  TOOLTIP_HOVER_EVENTS,
  type TooltipRegistration,
  useTooltipStore,
} from '@core/stores/tooltip.store.ts'
import { findTooltipContents } from '@core-test/find-tooltip-contents.ts'
import { hover } from '@core-test/hover.ts'
import { mountComposable } from '@core-test/mount-composable.ts'

function mountTooltipStore() {
  return mountComposable(() => ({ tooltipStore: useTooltipStore() })).wrapper.vm.tooltipStore
}

function createRegistration(content: string, overrides: Partial<TooltipRegistration> = {}): TooltipRegistration {
  return {
    target: document.createElement('button'),
    options: parseTooltipOptions(content),
    events: [TOOLTIP_HOVER_EVENTS],
    ...overrides,
  }
}

function createFocusableRegistration(content: string): TooltipRegistration {
  const registration = createRegistration(content, { events: [TOOLTIP_HOVER_EVENTS, TOOLTIP_FOCUS_EVENTS] })

  document.body.append(registration.target)
  onTestFinished(() => registration.target.remove())

  return registration
}

describe('tooltips', () => {
  it('lists a tooltip from its "on" event to its "off" event', () => {
    const registration = createRegistration('Name')

    mountTooltipStore().register(registration)

    expect(findTooltipContents()).toEqual([])

    hover(registration.target)

    expect(findTooltipContents()).toEqual(['Name'])

    registration.target.dispatchEvent(new MouseEvent('mouseleave'))

    expect(findTooltipContents()).toEqual([])
  })

  it('lists a tooltip on each of its events', () => {
    const registration = createFocusableRegistration('Name')

    mountTooltipStore().register(registration)
    registration.target.focus()

    expect(findTooltipContents()).toEqual(['Name'])

    registration.target.blur()

    expect(findTooltipContents()).toEqual([])
  })

  it('lists a tooltip until all its events are off', () => {
    const registration = createFocusableRegistration('Name')

    mountTooltipStore().register(registration)
    registration.target.focus()
    hover(registration.target)
    registration.target.blur()

    expect(findTooltipContents()).toEqual(['Name'])

    registration.target.dispatchEvent(new MouseEvent('mouseleave'))

    expect(findTooltipContents()).toEqual([])
  })

  it('does not list a tooltip on a focus the browser does not show', () => {
    const registration = createFocusableRegistration('Name')

    mountTooltipStore().register(registration)
    hover(registration.target)
    registration.target.dispatchEvent(new FocusEvent('focusin'))
    registration.target.dispatchEvent(new MouseEvent('mouseleave'))

    expect(findTooltipContents()).toEqual([])
  })

  it('hides the other tooltips of a target while its prioritized tooltip is listed', () => {
    const tooltipStore = mountTooltipStore()
    const registration = createRegistration('Name')

    tooltipStore.register(registration)
    tooltipStore.register(createRegistration('Reason', { target: registration.target, isPrioritized: true }))
    hover(registration.target)

    expect(findTooltipContents()).toEqual(['Reason'])
  })

  it('keeps the tooltips of the other targets while a prioritized tooltip is listed', () => {
    const tooltipStore = mountTooltipStore()
    const registration = createRegistration('Name')
    const prioritizedRegistration = createRegistration('Reason', { isPrioritized: true })

    tooltipStore.register(registration)
    tooltipStore.register(prioritizedRegistration)
    hover(registration.target)
    hover(prioritizedRegistration.target)

    expect(findTooltipContents()).toEqual(['Name', 'Reason'])
  })
})

describe('updateOptions', () => {
  it('changes the options of a listed tooltip', () => {
    const tooltipStore = mountTooltipStore()
    const registration = createRegistration('Name')

    const tooltipKey = tooltipStore.register(registration)
    hover(registration.target)
    tooltipStore.updateOptions(tooltipKey, parseTooltipOptions('New name'))

    expect(findTooltipContents()).toEqual(['New name'])
  })
})

describe('unregister', () => {
  it('removes a listed tooltip', () => {
    const tooltipStore = mountTooltipStore()
    const registration = createRegistration('Name')

    const tooltipKey = tooltipStore.register(registration)
    hover(registration.target)
    tooltipStore.unregister(tooltipKey)

    expect(findTooltipContents()).toEqual([])
  })

  it('stops listing the tooltip on its events', () => {
    const tooltipStore = mountTooltipStore()
    const registration = createRegistration('Name')

    const tooltipKey = tooltipStore.register(registration)
    tooltipStore.unregister(tooltipKey)
    hover(registration.target)

    expect(findTooltipContents()).toEqual([])
  })
})
