<template>
  <UiTitle>{{ t('dir:groups') }}</UiTitle>
  <UiInfo accent="info" wrap>{{ t('dir:groups-hint') }}</UiInfo>
  <UiCard>
    <VtsTable>
      <thead>
        <tr>
          <VtsHeaderCell>{{ t('dir:organization') }}</VtsHeaderCell>
          <VtsHeaderCell>{{ t('dir:group') }}</VtsHeaderCell>
        </tr>
      </thead>
      <tbody>
        <VtsRow v-for="group in portal.me?.groups ?? []" :key="group.id">
          <VtsTextCell>{{ group.organization }}</VtsTextCell>
          <VtsTextCell>{{ group.project }}</VtsTextCell>
        </VtsRow>
      </tbody>
    </VtsTable>
  </UiCard>
</template>

<script lang="ts" setup>
import { usePortalStore } from '@/stores/portal.store.ts'
import VtsHeaderCell from '@core/components/table/cells/VtsHeaderCell.vue'
import VtsTextCell from '@core/components/table/cells/VtsTextCell.vue'
import VtsRow from '@core/components/table/VtsRow.vue'
import VtsTable from '@core/components/table/VtsTable.vue'
import UiCard from '@core/components/ui/card/UiCard.vue'
import UiInfo from '@core/components/ui/info/UiInfo.vue'
import UiTitle from '@core/components/ui/title/UiTitle.vue'
import { useI18n } from 'vue-i18n'

const { t } = useI18n()
const portal = usePortalStore()
</script>
