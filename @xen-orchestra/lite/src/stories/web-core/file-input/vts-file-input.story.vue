<template>
  <ComponentStory
    v-slot="{ properties }"
    :params="[
      prop('label').str().required().preset('Disk image').widget(),
      prop('accept')
        .type('MaybeArray<string>')
        .required()
        .preset(['.raw', '.iso'])
        .widget(object())
        .help('Extensions or MIME types, one per item'),
      prop('file').type('File').help('The picked file, listed below the uploader. Driven by the story'),
      prop('error').type('InputWrapperMessage').widget(object()).help('Shown under the uploader'),
      prop('info').str().widget().help('Shown under the uploader, before the error'),
      prop('required').bool().widget(),
      event('select').args({ file: 'File' }).help('Emitted with the first accepted file the user picks or drops'),
      event('reject').help('Emitted when no file the user picks or drops is accepted'),
      event('remove').help('Emitted when the user deletes the listed file'),
    ]"
  >
    <VtsFileInput v-bind="properties" :file @select="pickedFile => (file = pickedFile)" @remove="file = undefined" />
  </ComponentStory>
</template>

<script lang="ts" setup>
import ComponentStory from '@/components/component-story/ComponentStory.vue'
import { event, prop } from '@/libs/story/story-param.ts'
import { object } from '@/libs/story/story-widget.ts'
import VtsFileInput from '@core/components/file-input/VtsFileInput.vue'
import { ref } from 'vue'

const file = ref<File>()
</script>
