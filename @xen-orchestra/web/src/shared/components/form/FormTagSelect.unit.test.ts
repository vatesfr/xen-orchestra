import FormTagSelect from '@/shared/components/form/FormTagSelect.vue'
import { findTags } from '@/test/find-rendered-values.ts'
import { findTooltipContent } from '@/test/find-tooltip-content.ts'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { t } from '@/test/i18n.ts'
import { collapseOnOverflowMock, mockCollapseOnOverflow } from '@/test/mock-collapse-on-overflow.ts'
import VtsTagSelect, { type TagSelectChanges } from '@core/components/tag-select/VtsTagSelect.vue'
import UiInputTag from '@core/components/ui/input-tag/UiInputTag.vue'
import { toDangerMessage } from '@core/utils/input-wrapper-message.util.ts'
import { findAccentedInfos, findInfoLabels } from '@core-test/find-accented-labels.ts'
import { findInputLabels } from '@core-test/find-input-labels.ts'
import { readForwardedFlag } from '@core-test/read-forwarded-flag.ts'
import { mount, type VueWrapper } from '@vue/test-utils'

mockCollapseOnOverflow()

beforeEach(() => {
  collapseOnOverflowMock.reset()
})

type TagSelectProps = InstanceType<typeof FormTagSelect>['$props']

function mountTagSelect(props: Partial<TagSelectProps> = {}) {
  return mount(FormTagSelect, {
    props: { label: 'Tags', modelValue: ['web', 'production'], ...props },
    global: createGlobalTestConfig(),
  })
}

function getTagSelect(props: Partial<TagSelectProps> = {}) {
  return mountTagSelect(props).getComponent(VtsTagSelect)
}

async function saveTags(wrapper: VueWrapper, changes: TagSelectChanges) {
  await wrapper.getComponent(VtsTagSelect).vm.$emit('save', changes)
}

it('renders its label', () => {
  expect(findInputLabels(mountTagSelect())).toEqual(['Tags'])
})

it('shows no message without information nor error', () => {
  expect(findInfoLabels(mountTagSelect())).toEqual([])
})

it('shows both its information and its error', () => {
  const wrapper = mountTagSelect({ info: 'Shared with the backups', error: toDangerMessage('Tags are required.') })

  expect(findInfoLabels(wrapper).sort()).toEqual(['Shared with the backups', 'Tags are required.'])
})

it('forwards restricted to the tag select when asked to', () => {
  expect(readForwardedFlag(mountTagSelect, VtsTagSelect, 'restricted')).toEqual([true, false])
})

it('leaves the field that opens the tag select enabled by default', () => {
  expect(getTagSelect().getComponent(UiInputTag).props('disabled')).toBe(false)
})

it('disables the field that opens the tag select when restricted', () => {
  expect(getTagSelect({ restricted: true }).getComponent(UiInputTag).props('disabled')).toBe(true)
})

it('shows the reason it is disabled for as a locked message', () => {
  const wrapper = mountTagSelect({ restricted: true, disabledReason: 'Permission required' })

  expect(findAccentedInfos(wrapper)).toEqual([{ label: 'Permission required', accent: 'locked' }])
})

it('lists its tags in alphabetical order in the field that opens the tag select', () => {
  const field = getTagSelect().getComponent(UiInputTag)

  expect(findTags(field)).toEqual(['production', 'web'])
})

it('lists no tag in the field when it has none', () => {
  expect(findTags(mountTagSelect({ modelValue: [] }))).toEqual([])
})

describe('when its tags overflow the field', () => {
  it('replaces the last tags with their number, listed in a tooltip', async () => {
    collapseOnOverflowMock.collapsedCount.value = 2
    const field = mountTagSelect({ modelValue: ['web', 'db', 'cache'] }).getComponent(UiInputTag)
    const more = field.get('.more')

    expect(findTags(field)).toEqual(['cache'])
    expect(more.text()).toBe(t('plus-n', { n: 2 }))
    expect(await findTooltipContent(more.element)).toBe('db, web')
  })

  it('measures them again when they change', async () => {
    const wrapper = mountTagSelect()

    await wrapper.setProps({ modelValue: ['web'] })

    expect(collapseOnOverflowMock.resetCollapsedCount).toHaveBeenCalledOnce()
  })
})

it('shows no tag count when its tags fit in the field', () => {
  expect(mountTagSelect().find('.more').exists()).toBe(false)
})

it('edits its tags in the tag select', () => {
  expect(getTagSelect().props('tags')).toEqual(['web', 'production'])
})

it('offers its suggestions in the tag select', () => {
  const suggestions = [{ tag: 'db', info: '1 VM' }]

  expect(getTagSelect({ suggestions }).props('suggestions')).toEqual(suggestions)
})

it.each([
  { edited: true, accent: 'success' },
  { edited: false, accent: 'neutral' },
])('gives the field the $accent accent when edited is $edited', ({ edited, accent }) => {
  expect(mountTagSelect({ edited }).getComponent(UiInputTag).props('accent')).toBe(accent)
})

it('is left when the tag select closes', async () => {
  const wrapper = mountTagSelect()

  await wrapper.getComponent(VtsTagSelect).vm.$emit('close')

  expect(wrapper.emitted('blur')).toHaveLength(1)
})

it('removes and adds the tags saved from the tag select, in alphabetical order', async () => {
  const wrapper = mountTagSelect()

  await saveTags(wrapper, { added: ['db', 'cache'], removed: ['web'] })

  expect(wrapper.emitted('update:modelValue')).toEqual([[['cache', 'db', 'production']]])
})

it('can remove all its tags from the tag select', async () => {
  const wrapper = mountTagSelect()

  await saveTags(wrapper, { added: [], removed: ['web', 'production'] })

  expect(wrapper.emitted('update:modelValue')).toEqual([[[]]])
})
