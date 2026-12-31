<template>
  <div class="backup-job-form-long-term-retention-row">
    <div class="row typo-body-regular">
      <I18nT keypath="long-term-retention:row" scope="global">
        <template #count>
          <span class="count">
            <UiInput
              v-model.number="retention"
              :accent="errorMessage !== undefined ? 'danger' : 'neutral'"
              type="number"
              @blur="emit('blur')"
            />
          </span>
        </template>
        <template #period>
          <span class="period typo-body-bold">{{ period }}</span>
        </template>
        <template #keep>
          <span class="keep">
            <VtsSelect :id="keepSelectId" accent="neutral" />
          </span>
        </template>
      </I18nT>
    </div>
    <UiInfo v-if="errorMessage !== undefined" accent="danger" wrap>
      {{ errorMessage }}
    </UiInfo>
  </div>
</template>

<script lang="ts" setup>
import { formatErrorMessage } from '@/shared/utils/form-error-message.util.ts'
import type { InputWrapperMessage } from '@core/components/input-wrapper/VtsInputWrapper.vue'
import type { FormSelectId } from '@core/packages/form-select'
import VtsSelect from '@core/components/select/VtsSelect.vue'
import UiInfo from '@core/components/ui/info/UiInfo.vue'
import UiInput from '@core/components/ui/input/UiInput.vue'
import { computed } from 'vue'
import { I18nT } from 'vue-i18n'

const { error } = defineProps<{
  period: string
  keepSelectId: FormSelectId
  error?: InputWrapperMessage
}>()

const emit = defineEmits<{ blur: [] }>()

const retention = defineModel<number | undefined>({ required: true })

const errorMessage = computed(() => formatErrorMessage(error))
</script>

<style lang="postcss" scoped>
.backup-job-form-long-term-retention-row {
  display: flex;
  flex-direction: column;
  gap: 0.4rem;

  .row {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 0.8rem 1.6rem;
  }

  .count {
    flex: 0 0 10rem;
    width: 10rem;
  }

  .period {
    margin-inline-end: -1.2rem;
  }

  .keep {
    flex: 0 0 18rem;
    width: 18rem;
  }
}
</style>
