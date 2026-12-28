<template>
  <div ref="rootRef" class="vts-tag-select">
    <div v-if="slots.trigger" class="trigger">
      <slot :bindings="triggerBindings" name="trigger" />
    </div>
    <template v-else-if="iconOnly">
      <UiButtonIcon
        ref="trigger"
        v-tooltip="triggerLabel"
        :aria-label="triggerLabel"
        :icon="triggerIcon"
        :disabled="busy"
        :restricted
        accent="brand"
        size="small"
      />
      <UiLoader v-if="busy" class="loader" />
    </template>
    <UiButton
      v-else
      ref="trigger"
      :left-icon="triggerIcon"
      :busy
      :restricted
      accent="brand"
      size="small"
      variant="tertiary"
    >
      {{ triggerLabel }}
    </UiButton>

    <template v-if="isOpen">
      <VtsBackdrop />

      <UiDropdownList
        ref="dropdownRef"
        :class="{ fullscreen: uiStore.isSmall, covering: hasTriggerSlot }"
        :style="floatingStyles"
        class="dropdown-list"
      >
        <template #before>
          <div v-if="hasEmptyTag || selectedTags.length > 0" class="current-tags">
            <UiTagsList>
              <VtsTag v-if="hasEmptyTag" value="" accent="brand" />
              <VtsTag
                v-for="tag of sortedSelectedTags"
                :key="tag"
                :value="tag"
                accent="brand"
                :removable="lockOf(tag) === undefined"
                wrap
                @remove="deselectTag(tag)"
              />
            </UiTagsList>
            <VtsIcon class="tags-icon" name="fa:tags" size="medium" />
          </div>
          <div class="search-container">
            <UiInput
              ref="searchRef"
              v-model="search"
              :placeholder="t('search-or-create-tag')"
              accent="neutral"
              right-icon="fa:magnifying-glass"
              clearable
              detached
            />
          </div>
          <div class="selection-actions">
            <UiButton
              :disabled="areAllVisibleTagsSelected"
              accent="brand"
              size="small"
              variant="tertiary"
              @click="selectVisibleTags()"
            >
              {{ t('action:select-all') }}
            </UiButton>
            <UiButton
              :disabled="!isSomeVisibleTagSelected"
              accent="brand"
              size="small"
              variant="tertiary"
              @click="deselectVisibleTags()"
            >
              {{ t('action:deselect-all') }}
            </UiButton>
          </div>
        </template>
        <UiDropdown v-if="options.length === 0" accent="normal" disabled>
          {{ t('no-result') }}
        </UiDropdown>
        <VtsTagSelectOption
          v-for="option of options"
          :key="option.id"
          :option
          :lock="lockOf(option.properties.value)"
        />
        <template #after>
          <div class="scoped-tag-hint typo-body-regular-small">{{ t('scoped-tag-hint') }}</div>
          <div class="footer">
            <UiButton accent="brand" size="small" variant="secondary" @click="cancel()">
              {{ t('cancel') }}
            </UiButton>
            <UiButton :disabled="hasLockedChanges" accent="brand" size="small" variant="primary" @click="save()">
              {{ t('action:save') }}
            </UiButton>
          </div>
        </template>
      </UiDropdownList>
    </template>
  </div>
</template>

<script lang="ts" setup>
import VtsBackdrop from '@core/components/backdrop/VtsBackdrop.vue'
import VtsIcon from '@core/components/icon/VtsIcon.vue'
import VtsTag from '@core/components/tag/VtsTag.vue'
import VtsTagSelectOption from '@core/components/tag-select/VtsTagSelectOption.vue'
import UiButton from '@core/components/ui/button/UiButton.vue'
import UiButtonIcon from '@core/components/ui/button-icon/UiButtonIcon.vue'
import UiDropdown from '@core/components/ui/dropdown/UiDropdown.vue'
import UiDropdownList from '@core/components/ui/dropdown/UiDropdownList.vue'
import UiInput from '@core/components/ui/input/UiInput.vue'
import UiLoader from '@core/components/ui/loader/UiLoader.vue'
import UiTagsList from '@core/components/ui/tag/UiTagsList.vue'
import { useTagSelectKeyboard } from '@core/composables/tag-select-keyboard.composable.ts'
import { vTooltip } from '@core/directives/tooltip.directive.ts'
import type { IconName } from '@core/icons'
import { type FormSelect, useFormSelect, useFormSelectController } from '@core/packages/form-select'
import { useUiStore } from '@core/stores/ui.store.ts'
import { keepIfEqual } from '@core/utils/keep-if-equal.util.ts'
import { sortTags } from '@core/utils/sort-tags.util.ts'
import { getTagChanges, hasTagChanges } from '@core/utils/tag-changes.util.ts'
import { syncRef, unrefElement } from '@vueuse/core'
import { type ComponentPublicInstance, computed, ref, shallowRef, useTemplateRef, watch, watchEffect } from 'vue'
import { useI18n } from 'vue-i18n'

export type TagSelectSuggestion = {
  tag: string
  info?: string
}

export type TagLock = (tag: string, change: 'add' | 'remove') => string | undefined

export type TagSelectChanges = {
  added: string[]
  removed: string[]
}

export type TagSelectTriggerBindings = {
  ref: (trigger: Element | ComponentPublicInstance | null) => void
  disabled: boolean
}

type TagSource = {
  id: string
  label: string
  info?: string
  isNew: boolean
}

export type TagOptionProperties = {
  info: string | undefined
  isNew: boolean
}

const {
  tags,
  suggestions = [],
  tagLock,
  restricted,
} = defineProps<{
  tags: string[]
  suggestions?: TagSelectSuggestion[]
  tagLock?: TagLock
  iconOnly?: boolean
  busy?: boolean
  restricted?: boolean
}>()

const emit = defineEmits<{
  save: [changes: TagSelectChanges]
  close: []
}>()

const slots = defineSlots<{
  trigger?(props: { bindings: TagSelectTriggerBindings }): any
}>()

const hasTriggerSlot = computed(() => slots.trigger !== undefined)

const { t } = useI18n()

const uiStore = useUiStore()

const hasTags = computed(() => tags.length > 0)

// The empty tag can't be created from XO 6: it is only displayed when it was set from elsewhere
const hasEmptyTag = computed(() => tags.includes(''))

const editableTags = computed(() => tags.filter(tag => tag !== ''))

const triggerIcon = computed<IconName>(() => (hasTags.value ? 'action:edit' : 'action:add'))

const triggerLabel = computed(() => (hasTags.value ? t('action:edit') : t('action:add')))

const search = ref('')

const selectedTags = ref<string[]>([])

const sortedSelectedTags = computed(() => sortTags(selectedTags.value))

const initialTags = ref<string[]>([])

// The direction of a change is relative to the tags when editing started.
// A user who can only add a tag can still undo the selection before saving.
const lockOf = (tag: string) => tagLock?.(tag, initialTags.value.includes(tag) ? 'remove' : 'add')

const changes = computed(() => getTagChanges(initialTags.value, selectedTags.value))

const hasChanges = computed(() => hasTagChanges(changes.value))

const hasLockedChanges = computed(() =>
  [...changes.value.added, ...changes.value.removed].some(tag => lockOf(tag) !== undefined)
)

const createdTags = ref<string[]>([])

const existingTags = computed(
  () =>
    new Set([
      ...initialTags.value,
      ...suggestions.map(({ tag }) => tag).filter(tag => tag !== ''),
      ...editableTags.value,
    ])
)

const sources = computed<TagSource[]>(previousSources => {
  const infoByTag = new Map(suggestions.map(({ tag, info }) => [tag, info]))
  const allTags = new Set([...createdTags.value, ...existingTags.value])
  const searchedTag = search.value.trim()

  const existingSources = sortTags([...allTags]).map(tag => ({
    id: tag,
    label: tag,
    info: infoByTag.get(tag),
    isNew: false,
  }))

  const newSources =
    searchedTag === '' || allTags.has(searchedTag)
      ? existingSources
      : [{ id: searchedTag, label: searchedTag, isNew: true }, ...existingSources]

  return keepIfEqual(previousSources, newSources)
})

const select = useFormSelect(sources, {
  multiple: true,
  searchable: true,
  disabled: () => restricted,
  model: selectedTags,
  option: {
    value: 'id',
    disabled: source => lockOf(source.id) !== undefined,
    properties: (source): TagOptionProperties => ({
      info: source.info,
      isNew: source.isNew,
    }),
  },
})

const { options } = select

syncRef(search, select.searchTerm)

const visibleTags = computed(() =>
  options.value
    .filter(option => !option.properties.isNew && !option.properties.disabled)
    .map(option => option.properties.value)
)

const areAllVisibleTagsSelected = computed(() => visibleTags.value.every(tag => selectedTags.value.includes(tag)))

const isSomeVisibleTagSelected = computed(() => visibleTags.value.some(tag => selectedTags.value.includes(tag)))

function selectVisibleTags() {
  selectedTags.value = [...new Set([...selectedTags.value, ...visibleTags.value])]
}

function deselectTag(tag: string) {
  selectedTags.value = selectedTags.value.filter(selectedTag => selectedTag !== tag)
}

function deselectVisibleTags() {
  selectedTags.value = selectedTags.value.filter(tag => !visibleTags.value.includes(tag))
}

const { rootRef, triggerRef, dropdownRef, searchRef, isOpen, floatingStyles, closeDropdown } = useFormSelectController(
  select as FormSelect,
  { fullscreen: () => uiStore.isSmall, lockPlacement: true, coverTrigger: hasTriggerSlot }
)

useTagSelectKeyboard({
  target: () => unrefElement(dropdownRef),
  itemSelector: '.vts-tag-select-option',
  onCancel: () => cancel(),
  onFocusLost: () => searchRef.value?.focus?.(),
})

const triggerButton = useTemplateRef('trigger')

const slotTrigger = shallowRef<HTMLElement>()

function setSlotTrigger(trigger: Element | ComponentPublicInstance | null) {
  const element = trigger instanceof Element ? trigger : trigger?.$el

  slotTrigger.value = element instanceof HTMLElement ? element : undefined
}

const triggerBindings = computed<TagSelectTriggerBindings>(() => ({
  ref: setSlotTrigger,
  disabled: restricted,
}))

watchEffect(() => {
  const element = hasTriggerSlot.value ? slotTrigger.value : unrefElement(triggerButton)

  triggerRef.value = element instanceof HTMLElement ? element : undefined
})

function cancel() {
  closeDropdown(true)
}

function save() {
  if (hasChanges.value && !hasLockedChanges.value) {
    emit('save', changes.value)
  }

  closeDropdown(true)
}

watch(selectedTags, newTags => {
  const newlyCreatedTags = newTags.filter(tag => !existingTags.value.has(tag) && !createdTags.value.includes(tag))

  if (newlyCreatedTags.length > 0) {
    createdTags.value = [...newlyCreatedTags, ...createdTags.value]
  }
})

watch(isOpen, open => {
  if (!open) {
    emit('close')

    return
  }

  initialTags.value = [...editableTags.value]
  createdTags.value = []
  selectedTags.value = [...editableTags.value]
})
</script>

<style lang="postcss" scoped>
.vts-tag-select {
  display: inline-flex;
  align-items: center;
  gap: 0.8rem;

  .trigger {
    flex: 1;
    min-width: 0;
  }

  .loader {
    color: var(--color-brand-item-base);
  }

  /*
   * A fixed height, the options list taking what the other parts leave: the dropdown keeps its size while searching or
   * selecting tags, so its edge facing away from the trigger does not move
   */
  .dropdown-list {
    width: max-content;
    min-width: 32rem;
    max-width: calc(100vw - 3.2rem);
    height: 44.6rem;
    z-index: var(--z-index-overlay-popup);

    :deep(.container) {
      flex: 1 1 0;
      min-height: 0;
    }

    .current-tags {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      flex-shrink: 0;
      gap: 0.8rem;
      max-height: 11rem;
      padding: 0.8rem 1.2rem;
      overflow-y: auto;
      border-bottom: 0.1rem solid var(--color-neutral-border);
      contain: inline-size;

      .tags-icon {
        position: sticky;
        top: 0;
        flex-shrink: 0;
        color: var(--color-brand-item-base);
      }
    }

    .search-container {
      background-color: var(--color-neutral-background-primary);
      padding: 0.4rem;
    }

    .selection-actions {
      display: flex;
      justify-content: flex-end;
      gap: 0.8rem;
      padding: 0.4rem 0.8rem;
      background-color: var(--color-neutral-background-secondary);
    }

    .scoped-tag-hint {
      padding: 0.8rem 1.2rem;
      color: var(--color-neutral-txt-secondary);
      background-color: var(--color-neutral-background-disabled);
    }

    .footer {
      display: flex;
      gap: 0.8rem;
      padding: 0.8rem 1.2rem;
      border-top: 0.1rem solid var(--color-neutral-border);
      background-color: var(--color-neutral-background-secondary);
    }

    &.covering {
      min-width: 0;

      .current-tags {
        padding-inline: 1.6rem;

        .tags-icon {
          margin-block-start: 0.6rem;
          color: var(--color-brand-txt-base);
        }
      }
    }

    &.fullscreen {
      position: fixed;
      inset: 0;
      width: 100dvw;
      min-width: 0;
      max-width: none;
      height: 100dvh;
      max-height: none;
      border: none;
      border-radius: 0;
    }
  }
}
</style>
