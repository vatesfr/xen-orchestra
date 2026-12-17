<template>
  <VtsTable :state="instances.length === 0 ? { type: 'no-data', size: 'small' } : undefined">
    <thead>
      <tr>
        <VtsHeaderCell>{{ t('dir:instances') }}</VtsHeaderCell>
        <VtsHeaderCell>{{ t('dir:plan') }}</VtsHeaderCell>
        <VtsHeaderCell v-if="!compact">{{ t('dir:tier') }}</VtsHeaderCell>
        <VtsHeaderCell v-if="!compact">{{ t('dir:image') }}</VtsHeaderCell>
        <VtsHeaderCell v-if="!compact">{{ t('dir:lifetime') }}</VtsHeaderCell>
        <VtsHeaderCell>{{ t('status') }}</VtsHeaderCell>
      </tr>
    </thead>
    <tbody>
      <VtsRow v-for="instance in instances" :key="instance.id" :warning="instance.state === 'pending-deletion'">
        <VtsLinkCell :to="`/instances/${instance.id}/console`" :icon="OS_ICON[tenant.imageById(instance.imageId).os]">
          {{ instance.name }}
          <template v-if="instance.ipv4 !== undefined" #suffix>
            <span class="typo-body-regular-small muted">{{ instance.ipv4 }}</span>
          </template>
        </VtsLinkCell>
        <VtsTextCell>{{ tenant.offeringById(instance.offeringId).name }}</VtsTextCell>
        <VtsTagCell v-if="!compact" :tag="tenant.vmClassById(instance.vmClassId).name" accent="info" />
        <VtsTextCell v-if="!compact">
          {{ tenant.imageById(instance.imageId).name }}
          <span class="typo-body-regular-small muted">· {{ versionOf(instance) }}</span>
        </VtsTextCell>
        <VtsTextCell v-if="!compact">
          {{ instance.expiresAt ? t('dir:expires-in-days', { n: daysUntil(instance.expiresAt) }) : t('dir:no-expiry') }}
        </VtsTextCell>
        <UiTableCell>
          <UiTag :accent="STATE_ACCENT[instance.state]" variant="secondary" :icon="STATE_ICON[instance.state]">
            {{ t(STATE_LABEL[instance.state]) }}
          </UiTag>
        </UiTableCell>
      </VtsRow>
    </tbody>
  </VtsTable>
</template>

<script lang="ts" setup>
import { daysUntil } from '@/shared/format.ts'
import type { Image, Instance, VmState } from '@/shared/types.ts'
import { useTenantStore } from '@/stores/tenant.store.ts'
import VtsHeaderCell from '@core/components/table/cells/VtsHeaderCell.vue'
import VtsLinkCell from '@core/components/table/cells/VtsLinkCell.vue'
import VtsTagCell from '@core/components/table/cells/VtsTagCell.vue'
import VtsTextCell from '@core/components/table/cells/VtsTextCell.vue'
import VtsRow from '@core/components/table/VtsRow.vue'
import VtsTable from '@core/components/table/VtsTable.vue'
import UiTableCell from '@core/components/ui/table-cell/UiTableCell.vue'
import UiTag, { type TagAccent } from '@core/components/ui/tag/UiTag.vue'
import type { IconName } from '@core/icons'
import { useI18n } from 'vue-i18n'

defineProps<{ instances: Instance[]; compact?: boolean }>()

const { t } = useI18n()
const tenant = useTenantStore()

const versionOf = (instance: Instance) =>
  tenant.versionLabel(tenant.imageById(instance.imageId), instance.imageVersionId)?.label.split(' ')[0] ?? ''

const OS_ICON: Record<Image['os'], IconName> = {
  debian: 'fa:server',
  ubuntu: 'fa:server',
  alma: 'fa:server',
  windows: 'fa:desktop',
}

const STATE_ACCENT: Record<VmState, TagAccent> = {
  running: 'success',
  stopped: 'neutral',
  'pending-deletion': 'warning',
}
const STATE_ICON: Record<VmState, IconName> = {
  running: 'fa:circle-play',
  stopped: 'fa:stop',
  'pending-deletion': 'fa:clock',
}
const STATE_LABEL: Record<VmState, string> = {
  running: 'dir:running',
  stopped: 'dir:stopped',
  'pending-deletion': 'dir:pending-deletion',
}
</script>

<style lang="postcss" scoped>
.muted {
  color: var(--color-neutral-txt-secondary);
}
</style>
