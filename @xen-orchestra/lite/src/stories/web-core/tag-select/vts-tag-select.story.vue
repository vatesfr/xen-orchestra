<template>
  <ComponentStory
    v-slot="{ properties }"
    :params="[
      model('tags')
        .prop(p => p.arr('string'))
        .required()
        .help('Currently selected tags, only updated with `autoSave`: `save` is emitted otherwise'),
      prop('suggestions').arr('TagSelectSuggestion').preset(suggestions).widget(),
      prop('iconOnly').bool().widget().help('Displays the `Add`/`Edit` trigger as an icon with a tooltip'),
      prop('busy').bool().widget().help('Displays the trigger as busy, e.g. while the tags are being saved'),
      prop('autoSave')
        .bool()
        .widget()
        .help('Updates the tags on each change, without the cancel and save buttons, for a form saved as a whole'),
      event('save')
        .args({ changes: 'TagSelectChanges' })
        .help('Emitted with the added and removed tags when clicking `Save`. `Cancel` discards the changes'),
      event('close').help('Emitted when the dropdown closes, saved or not'),
      slot('trigger')
        .prop('bindings', 'TagSelectTriggerBindings')
        .help(
          'Replaces the trigger button. The element given `bindings` opens the dropdown, which covers it at its width, and gets the focus back once it closes'
        ),
    ]"
  >
    <UiTagsList>
      <VtsTag v-for="tag of tags" :key="tag" :value="tag" accent="brand" />
      <VtsTagSelect v-bind="properties" v-model:tags="tags" @save="changes => saveTags(changes)" />
    </UiTagsList>
  </ComponentStory>
</template>

<script lang="ts" setup>
import ComponentStory from '@/components/component-story/ComponentStory.vue'
import { event, model, prop, slot } from '@/libs/story/story-param.ts'
import VtsTag from '@core/components/tag/VtsTag.vue'
import VtsTagSelect, {
  type TagSelectChanges,
  type TagSelectSuggestion,
} from '@core/components/tag-select/VtsTagSelect.vue'
import UiTagsList from '@core/components/ui/tag/UiTagsList.vue'
import { ref } from 'vue'

const tags = ref(['production', 'env=prod'])

const suggestions: TagSelectSuggestion[] = [
  { tag: 'production' },
  { tag: 'staging' },
  { tag: 'env=prod' },
  { tag: 'env=dev' },
  { tag: 'xo:no-bak', info: 'Excludes the VM from backups' },
  { tag: 'xo:notify-on-snapshot', info: 'Notifies when a snapshot is created' },
]

function saveTags({ added, removed }: TagSelectChanges) {
  tags.value = [...tags.value.filter(tag => !removed.includes(tag)), ...added]
}
</script>
