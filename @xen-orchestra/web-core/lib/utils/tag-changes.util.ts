import type { TagSelectChanges } from '@core/components/tag-select/VtsTagSelect.vue'

export function getTagChanges(initialTags: string[], tags: string[]): TagSelectChanges {
  return {
    added: tags.filter(tag => !initialTags.includes(tag)),
    removed: initialTags.filter(tag => !tags.includes(tag)),
  }
}

export function hasTagChanges({ added, removed }: TagSelectChanges) {
  return added.length > 0 || removed.length > 0
}

export function applyTagChanges(tags: string[], { added, removed }: TagSelectChanges) {
  return [...tags.filter(tag => !removed.includes(tag)), ...added.filter(tag => !tags.includes(tag))]
}
