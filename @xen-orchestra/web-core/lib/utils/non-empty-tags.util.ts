export function getNonEmptyTags(tags: string[]) {
  return tags.filter(tag => tag.trim() !== '')
}
