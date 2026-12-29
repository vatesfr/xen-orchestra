<template>
  <UiCard class="pool-dashboard-hosts-patches">
    <UiCardTitle>
      {{ t('patches') }}
      <template v-if="areAllLoaded && count > 0" #info>
        <span class="missing-patches-info">
          {{ t('n-missing', { n: count }) }}
        </span>
      </template>
    </UiCardTitle>
    <div class="table-wrapper">
      <HostPatchesTable :patches :busy="!areSomeLoaded" />
    </div>
  </UiCard>
</template>

<script lang="ts" setup>
import HostPatchesTable from '@/components/HostPatchesTable.vue'
import { useHostPatches } from '@/composables/host-patches.composable.ts'
import { useHostStore } from '@/stores/xen-api/host.store.ts'
import UiCard from '@core/components/ui/card/UiCard.vue'
import UiCardTitle from '@core/components/ui/card-title/UiCardTitle.vue'
import { useI18n } from 'vue-i18n'

const { t } = useI18n()

const { records: hosts } = useHostStore().subscribe()

const { count, patches, areAllLoaded, areSomeLoaded } = useHostPatches(hosts)
</script>

<style lang="postcss" scoped>
.pool-dashboard-hosts-patches {
  max-height: 46.2rem;

  .missing-patches-info {
    color: var(--color-danger-txt-base);
  }

  .table-wrapper {
    --vts-table-sticky-top: 0.1rem;

    overflow-y: auto;
    margin-inline: -2.4rem;
    margin-block-end: -1.2rem;

    .table {
      margin-top: -0.1rem;
    }
  }
}
</style>
