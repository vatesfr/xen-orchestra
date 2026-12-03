<template>
  <VtsFileUploaderContainer>
    <VtsInputWrapper :label :message="error">
      <UiFileUploader
        accent="neutral"
        :accept
        :required
        @select="files => emit('select', files[0])"
        @reject="emit('reject')"
      />
    </VtsInputWrapper>
    <template #file-list>
      <UiFileList v-if="file !== undefined">
        <UiFileItem :file status="uploaded" @delete="emit('remove')" />
      </UiFileList>
    </template>
  </VtsFileUploaderContainer>
</template>

<script lang="ts" setup>
import VtsFileUploaderContainer from '@core/components/file-uploader-container/VtsFileUploaderContainer.vue'
import VtsInputWrapper, { type InputWrapperMessage } from '@core/components/input-wrapper/VtsInputWrapper.vue'
import UiFileItem from '@core/components/ui/file-item/UiFileItem.vue'
import UiFileList from '@core/components/ui/file-list/UiFileList.vue'
import UiFileUploader from '@core/components/ui/file-uploader/UiFileUploader.vue'
import type { MaybeArray } from '@core/types/utility.type.ts'

defineProps<{
  label: string
  accept: MaybeArray<string>
  file?: File
  error?: InputWrapperMessage
  required?: boolean
}>()

const emit = defineEmits<{
  select: [file: File]
  reject: []
  remove: []
}>()
</script>
