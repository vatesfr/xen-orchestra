<template>
  <VtsSidePanel :has-selection="upgradablePackage !== undefined" @close="emit('close')">
    <UiPanelCard v-if="upgradablePackage !== undefined">
      <UiPanelCardTitle size="medium" :label="upgradablePackage.name" />
      <VtsCardRowList>
        <VtsCardRowKeyValue>
          <template #key>{{ t('os-updates:current-version') }}</template>
          <template #value>{{ upgradablePackage.installedVersion }}</template>
          <template #addons>
            <VtsCopyButton :value="upgradablePackage.installedVersion" />
          </template>
        </VtsCardRowKeyValue>
        <VtsCardRowKeyValue>
          <template #key>{{ t('os-updates:new-version') }}</template>
          <template #value>{{ upgradablePackage.version }}</template>
          <template #addons>
            <VtsCopyButton :value="upgradablePackage.version" />
          </template>
        </VtsCardRowKeyValue>
        <VtsCardRowKeyValue>
          <template #key>{{ t('release') }}</template>
          <template #value>{{ upgradablePackage.release }}</template>
          <template #addons>
            <VtsCopyButton :value="upgradablePackage.release" />
          </template>
        </VtsCardRowKeyValue>
        <VtsCardRowKeyValue truncate align-top>
          <template #key>{{ t('description') }}</template>
          <template #value>{{ upgradablePackage.description }}</template>
          <template v-if="upgradablePackage.description !== ''" #addons>
            <VtsCopyButton :value="upgradablePackage.description" />
          </template>
        </VtsCardRowKeyValue>
      </VtsCardRowList>
    </UiPanelCard>
  </VtsSidePanel>
</template>

<script lang="ts" setup>
import VtsCardRowKeyValue from '@core/components/card/VtsCardRowKeyValue.vue'
import VtsCardRowList from '@core/components/card/VtsCardRowList.vue'
import VtsCopyButton from '@core/components/copy-button/VtsCopyButton.vue'
import VtsSidePanel from '@core/components/panel/VtsSidePanel.vue'
import UiPanelCard from '@core/components/ui/panel-card/UiPanelCard.vue'
import UiPanelCardTitle from '@core/components/ui/panel-card-title/UiPanelCardTitle.vue'
import type { UpgradablePackage } from '@vates/types'
import { useI18n } from 'vue-i18n'

defineProps<{
  upgradablePackage?: UpgradablePackage
}>()

const emit = defineEmits<{
  close: []
}>()

const { t } = useI18n()
</script>
