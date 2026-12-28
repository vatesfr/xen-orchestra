<template>
  <VtsStateHero v-if="!isVdfAvailabilityReady" format="page" type="busy" size="medium" class="vdf-gate" />
  <VtsStateHero v-else-if="!isVdfEnabled" format="page" type="no-data" size="medium" class="vdf-gate">
    {{ t('firewall:gate:disabled') }}
  </VtsStateHero>
  <VtsStateHero
    v-else-if="poolId !== undefined && !hasVdfAgent(poolId)"
    format="page"
    type="no-data"
    size="medium"
    class="vdf-gate"
  >
    {{ t('firewall:gate:no-agent') }}
  </VtsStateHero>
  <VtsStateHero v-else-if="isPending" format="page" type="busy" size="medium" class="vdf-gate" />
  <VtsStateHero v-else-if="isUnavailable" format="page" type="error" size="medium" class="vdf-gate">
    {{ t('firewall:error:unreachable') }}
  </VtsStateHero>
  <!-- vdf#141: the pool's firewall takes the read right -->
  <VtsStateHero
    v-else-if="poolId !== undefined && !can('read')"
    format="page"
    type="no-data"
    size="medium"
    class="vdf-gate"
  >
    {{ t('firewall:gate:no-right', { right: rightLabel('read') }) }}
  </VtsStateHero>
  <slot v-else />
</template>

<script lang="ts" setup>
import { useVdfAvailability } from '@/modules/vdf/composables/vdf-availability.composable.ts'
import { useVdfFirewallRights } from '@/modules/vdf/composables/vdf-rights.composable.ts'
import VtsStateHero from '@core/components/state-hero/VtsStateHero.vue'
import { useI18n } from 'vue-i18n'

// Firewall pages opened while the plugin is off (tech preview, opt-in), for
// a pool whose hosts never ran the agent, or by a user who may not see the
// pool's firewall
const { poolId } = defineProps<{
  poolId?: string
}>()

const { t } = useI18n()

const { isVdfEnabled, isVdfAvailabilityReady, hasVdfAgent } = useVdfAvailability()

const { can, rightLabel, isPending, isUnavailable } = useVdfFirewallRights(() => poolId)
</script>

<style lang="postcss" scoped>
.vdf-gate {
  margin: 0.8rem;
}
</style>
