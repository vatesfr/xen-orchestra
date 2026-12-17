<template>
  <UiTitle>{{ t('dir:ssh-api-keys') }}</UiTitle>
  <p class="typo-body-regular subtitle">{{ t('dir:keys-subtitle') }}</p>

  <UiCard>
    <div class="card-header">
      <UiCardTitle>
        {{ t('dir:ssh-keys') }}
        <template #info
          ><UiCounter :value="tenant.currentUser.sshKeys.length" accent="neutral" size="small" variant="secondary"
        /></template>
        <template #description>{{ t('dir:ssh-keys-installed') }}</template>
      </UiCardTitle>
      <UiButton accent="brand" left-icon="fa:plus" size="small" variant="secondary">{{
        t('dir:add-ssh-key')
      }}</UiButton>
    </div>
    <VtsTable :state="tenant.currentUser.sshKeys.length === 0 ? { type: 'no-data', size: 'small' } : undefined">
      <tbody>
        <VtsRow v-for="key in tenant.currentUser.sshKeys" :key="key.id">
          <VtsTextCell :left-icon="{ icon: 'fa:key' }">
            {{ key.title }}
            <span class="typo-body-regular-small muted"> · {{ key.fingerprint }}</span>
          </VtsTextCell>
          <VtsTagCell :tag="key.type" accent="neutral" />
          <UiTableCell align="end">
            <UiButton accent="danger" left-icon="fa:trash" size="small" variant="tertiary">{{
              t('action:remove')
            }}</UiButton>
          </UiTableCell>
        </VtsRow>
      </tbody>
    </VtsTable>
  </UiCard>

  <UiCard>
    <div class="card-header">
      <UiCardTitle>
        {{ t('dir:api-keys') }}
        <template #info><UiCounter value="0" accent="neutral" size="small" variant="secondary" /></template>
        <template #description>{{ t('dir:api-keys-description') }}</template>
      </UiCardTitle>
      <UiButton accent="brand" left-icon="fa:plus" size="small" variant="secondary">{{
        t('dir:create-api-key')
      }}</UiButton>
    </div>
    <VtsStateHero format="card" size="small" type="no-data">{{ t('dir:no-api-key') }}</VtsStateHero>
    <div class="example">
      <span class="typo-body-regular-small muted">{{ t('dir:api-example') }}</span>
      <VtsCodeSnippet
        :content="`curl -H &quot;Authorization: Bearer $KEY&quot; ${apiUrl}/rest/v0/vms?filter=resourceSet:${tenant.currentProjectId}`"
        copy
      />
    </div>
  </UiCard>
</template>

<script lang="ts" setup>
import { useTenantStore } from '@/stores/tenant.store.ts'
import VtsCodeSnippet from '@core/components/code-snippet/VtsCodeSnippet.vue'
import VtsStateHero from '@core/components/state-hero/VtsStateHero.vue'
import VtsTagCell from '@core/components/table/cells/VtsTagCell.vue'
import VtsTextCell from '@core/components/table/cells/VtsTextCell.vue'
import VtsRow from '@core/components/table/VtsRow.vue'
import VtsTable from '@core/components/table/VtsTable.vue'
import UiButton from '@core/components/ui/button/UiButton.vue'
import UiCard from '@core/components/ui/card/UiCard.vue'
import UiCardTitle from '@core/components/ui/card-title/UiCardTitle.vue'
import UiCounter from '@core/components/ui/counter/UiCounter.vue'
import UiTableCell from '@core/components/ui/table-cell/UiTableCell.vue'
import UiTitle from '@core/components/ui/title/UiTitle.vue'
import { useI18n } from 'vue-i18n'

const { t } = useI18n()
const tenant = useTenantStore()

const apiUrl = window.location.origin
</script>

<style lang="postcss" scoped>
.subtitle {
  margin: -1.6rem 0 0;
  color: var(--color-neutral-txt-secondary);
}

.card-header {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 1.6rem;
}

.example {
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
  margin-top: 1.6rem;
}

.muted {
  color: var(--color-neutral-txt-secondary);
}
</style>
