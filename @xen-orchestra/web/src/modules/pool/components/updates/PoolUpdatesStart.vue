<template>
  <VtsColumns class="pool-updates-start">
    <VtsColumn>
      <UiCard>
        <UiCardTitle>
          {{ t('missing-patches') }}
          <template v-if="poolMissingPatches.length > 0" #info>
            {{ t('n-missing', poolMissingPatches.length) }}
          </template>
        </UiCardTitle>
        <VtsStateHero v-if="!arePoolMissingPatchesReady" format="card" type="busy" size="medium" />
        <VtsStateHero v-else-if="hasPoolMissingPatchesError" format="card" type="error" size="small">
          {{ t('error-no-data') }}
        </VtsStateHero>
        <div v-else class="table-wrapper">
          <HostPatchesTable :patches="poolMissingPatches" />
        </div>
      </UiCard>
    </VtsColumn>
    <VtsColumn>
      <UiCard>
        <UiCardTitle>{{ t('rolling-update:before-you-start') }}</UiCardTitle>
        <template v-if="!restricted">
          <VtsStateHero v-if="!isPrecheckReady" format="card" type="busy" size="medium" />
          <VtsStateHero v-else-if="hasPrecheckError" format="card" type="error" size="small">
            {{ t('error-no-data') }}
          </VtsStateHero>
          <ul v-else class="checks">
            <li v-for="check in checks" :key="check.id">
              <PoolUpdatesCheck :check :pool />
            </li>
          </ul>
        </template>
        <VtsButtonGroup>
          <UiButton
            variant="primary"
            accent="brand"
            size="medium"
            :busy="isStarting"
            :disabled="!canStart && !restricted"
            :restricted
            @click="emit('start')"
          >
            {{ t('action:start-rolling-update') }}
          </UiButton>
        </VtsButtonGroup>
      </UiCard>
    </VtsColumn>
  </VtsColumns>
</template>

<script lang="ts" setup>
import HostPatchesTable from '@/modules/host/components/HostPatchesTable.vue'
import PoolUpdatesCheck from '@/modules/pool/components/updates/PoolUpdatesCheck.vue'
import type { FrontXoPool } from '@/modules/pool/remote-resources/use-xo-pool-collection.ts'
import { useXoPoolMissingPatchesCollection } from '@/modules/pool/remote-resources/use-xo-pool-missing-patches-collection.ts'
import { useXoPoolRollingUpdatePrecheck } from '@/modules/pool/remote-resources/use-xo-pool-rolling-update-precheck.ts'
import VtsButtonGroup from '@core/components/button-group/VtsButtonGroup.vue'
import VtsColumn from '@core/components/column/VtsColumn.vue'
import VtsColumns from '@core/components/columns/VtsColumns.vue'
import VtsStateHero from '@core/components/state-hero/VtsStateHero.vue'
import UiButton from '@core/components/ui/button/UiButton.vue'
import UiCard from '@core/components/ui/card/UiCard.vue'
import UiCardTitle from '@core/components/ui/card-title/UiCardTitle.vue'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const { pool, isStarting, restricted } = defineProps<{
  pool: FrontXoPool
  isStarting: boolean
  canStart: boolean
  restricted?: boolean
}>()

const emit = defineEmits<{
  start: []
}>()

const { t } = useI18n()

const { poolMissingPatches, arePoolMissingPatchesReady, hasPoolMissingPatchesError } =
  useXoPoolMissingPatchesCollection({}, () => pool.id)

const isPrecheckEnabled = computed(() => !restricted)

const { checks, isPrecheckReady, hasPrecheckError } = useXoPoolRollingUpdatePrecheck(
  { isEnabled: isPrecheckEnabled },
  () => pool.id
)
</script>

<style lang="postcss" scoped>
.pool-updates-start {
  .table-wrapper {
    overflow-y: auto;
    margin-inline: -2.4rem;
    border-block: 0.1rem solid var(--color-neutral-border);
  }

  .checks {
    display: flex;
    flex-direction: column;
    gap: 0.8rem;
  }
}
</style>
