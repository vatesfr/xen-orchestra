<template>
  <VtsTable
    :state="instances.length === 0 ? { type: 'no-data', size: 'small', message: t('dir:no-instance') } : undefined"
  >
    <thead>
      <tr>
        <VtsHeaderCell>{{ t('dir:name') }}</VtsHeaderCell>
        <VtsHeaderCell>{{ t('dir:state') }}</VtsHeaderCell>
        <VtsHeaderCell>{{ t('dir:size') }}</VtsHeaderCell>
        <VtsHeaderCell v-if="!compact">{{ t('dir:ip') }}</VtsHeaderCell>
        <VtsHeaderCell v-if="!compact">{{ t('dir:created-on') }}</VtsHeaderCell>
      </tr>
    </thead>
    <tbody>
      <VtsRow v-for="instance in instances" :key="instance.id">
        <VtsLinkCell :to="`/instances/${instance.id}`" icon="fa:server">{{ instance.name_label }}</VtsLinkCell>
        <UiTableCell>
          <UiTag :accent="instance.power_state === 'Running' ? 'success' : 'neutral'" variant="secondary">
            {{ STATE_LABEL[instance.power_state] ?? instance.power_state }}
          </UiTag>
        </UiTableCell>
        <VtsTextCell>{{ instance.CPUs.number }} vCPU · {{ formatGiB(allocatedMemory(instance)) }}</VtsTextCell>
        <VtsTextCell v-if="!compact">{{ instance.mainIpAddress ?? t('dir:waiting-ip') }}</VtsTextCell>
        <VtsTextCell v-if="!compact">{{
          instance.creation?.date ? formatDate(instance.creation.date) : '-'
        }}</VtsTextCell>
      </VtsRow>
    </tbody>
  </VtsTable>
</template>

<script lang="ts" setup>
import { allocatedMemory, formatDate, formatGiB, STATE_LABEL } from '@/shared/format.ts'
import type { Instance } from '@/shared/types.ts'
import VtsHeaderCell from '@core/components/table/cells/VtsHeaderCell.vue'
import VtsLinkCell from '@core/components/table/cells/VtsLinkCell.vue'
import VtsTextCell from '@core/components/table/cells/VtsTextCell.vue'
import VtsRow from '@core/components/table/VtsRow.vue'
import VtsTable from '@core/components/table/VtsTable.vue'
import UiTableCell from '@core/components/ui/table-cell/UiTableCell.vue'
import UiTag from '@core/components/ui/tag/UiTag.vue'
import { useI18n } from 'vue-i18n'

defineProps<{ instances: Instance[]; compact?: boolean }>()

const { t } = useI18n()
</script>
