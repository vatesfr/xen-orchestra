import { vTooltip } from '@core/directives/tooltip.directive.ts'
import { findTooltipContents } from '@core-test/find-tooltip-contents.ts'
import { hover } from '@core-test/hover.ts'
import { mountWithSetup } from '@core-test/mount-with-setup.ts'
import { defineComponent, h, nextTick, ref, type VNode, withDirectives } from 'vue'

function mountTarget(renderTarget: () => VNode | undefined) {
  return mountWithSetup(() => renderTarget)
}

it('shows its content while the element is hovered', () => {
  const target = mountTarget(() => withDirectives(h('div'), [[vTooltip, 'Name']])).element

  hover(target)

  expect(findTooltipContents()).toEqual(['Name'])

  target.dispatchEvent(new MouseEvent('mouseleave'))

  expect(findTooltipContents()).toEqual([])
})

it('shows its content while the element is focused, with the focus modifier', () => {
  const target = mountWithSetup(
    () => () => withDirectives(h('button'), [[vTooltip, 'Name', undefined, { focus: true }]]),
    { attachTo: document.body }
  ).element

  hover(target)

  expect(findTooltipContents()).toEqual([])

  target.focus()

  expect(findTooltipContents()).toEqual(['Name'])
})

it('follows its value', async () => {
  const content = ref('Name')
  const target = mountTarget(() => withDirectives(h('div'), [[vTooltip, content.value]])).element

  hover(target)
  content.value = 'New name'
  await nextTick()

  expect(findTooltipContents()).toEqual(['New name'])
})

it('removes its tooltip with the element', async () => {
  const isRendered = ref(true)

  const wrapper = mountTarget(() => {
    if (!isRendered.value) {
      return undefined
    }

    return withDirectives(h('div'), [[vTooltip, 'Name']])
  })

  hover(wrapper.element)
  isRendered.value = false
  await nextTick()

  expect(findTooltipContents()).toEqual([])
})

it('keeps the tooltip of the parent when a component already sets one on its root element', () => {
  const Child = defineComponent({
    render: () => withDirectives(h('div'), [[vTooltip, 'Child']]),
  })

  const target = mountTarget(() => withDirectives(h(Child), [[vTooltip, 'Parent']])).element

  hover(target)

  expect(findTooltipContents()).toEqual(['Parent'])
})
