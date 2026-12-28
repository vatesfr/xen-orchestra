<template>
  <details class="strict-admission-check" @toggle="expanded = ($event.target as HTMLDetailsElement).open">
    <summary class="typo-body-bold-small">{{ t('firewall:network:strict:check') }}</summary>
    <div v-if="expanded" class="report">
      <UiInfo v-if="hasVifFetchError" accent="warning" wrap>{{ t('firewall:network:strict:error') }}</UiInfo>
      <UiInfo v-else-if="!areVifsReady || areVifsFetching" accent="muted">{{ t('loading') }}</UiInfo>
      <template v-else>
        <span>{{ t('firewall:network:strict:scope') }}</span>
        <UiInfo v-if="report.total === 0" accent="muted" wrap>{{ t('firewall:network:strict:empty') }}</UiInfo>
        <template v-else>
          <UiInfo :accent="report.blockers.length > 0 ? 'warning' : 'muted'" wrap>
            {{ t('firewall:network:strict:blocked', { n: report.blockers.length }, report.blockers.length) }}
          </UiInfo>
          <span>{{ t('firewall:network:strict:inherited', { n: report.inherited }) }}</span>
          <span>{{ t('firewall:network:strict:excluded', { n: report.excluded }) }}</span>
          <ul v-if="report.blockers.length > 0" class="blockers">
            <li v-for="{ vif, mode } of report.blockers" :key="vif.id">
              <strong>{{ getVmById(vif.$VM)?.name_label }} {{ vif.MAC || vif.id }}</strong>
              {{ t(`firewall:network:strict:${mode}`) }}
            </li>
          </ul>
        </template>
      </template>
    </div>
  </details>
</template>

<script lang="ts" setup>
import type { FrontXoNetwork } from '@/modules/network/remote-resources/use-xo-network-collection.ts'
import { strictAdmissionCheck } from '@/modules/vdf/utils/vdf-networks.util.ts'
import { useXoVifCollection } from '@/modules/vif/remote-resources/use-xo-vif-collection.ts'
import { useXoVmCollection } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import UiInfo from '@core/components/ui/info/UiInfo.vue'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'

const { network } = defineProps<{ network: FrontXoNetwork }>()
const { t } = useI18n()
const { vifs, areVifsReady, areVifsFetching, hasVifFetchError } = useXoVifCollection()
const { getVmById } = useXoVmCollection()

const expanded = ref(false)
const report = computed(() => strictAdmissionCheck(network, vifs.value))
</script>

<style lang="postcss" scoped>
.strict-admission-check {
  summary {
    cursor: pointer;
  }

  .report {
    display: flex;
    flex-direction: column;
    gap: 0.8rem;
    margin-block-start: 0.8rem;
  }

  .blockers {
    max-height: 16rem;
    overflow: auto;
    overflow-wrap: anywhere;
  }
}
</style>
