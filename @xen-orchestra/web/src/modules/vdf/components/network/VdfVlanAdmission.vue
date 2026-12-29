<template>
  <div class="vlan-check">
    <strong>{{ t('firewall:vlan:title') }}</strong>
    <UiInfo accent="muted" wrap>{{ t('firewall:vlan:scope') }}</UiInfo>
    <div>
      <UiButton variant="secondary" accent="brand" size="small" :busy @click="run()">
        {{ t('firewall:vlan:check') }}
      </UiButton>
    </div>
    <UiInfo v-if="failed" accent="warning" wrap>{{ t('firewall:vlan:error') }}</UiInfo>
    <template v-if="report">
      <UiInfo v-if="!report.consistent" accent="warning" wrap>{{ t('firewall:vlan:inconsistent') }}</UiInfo>
      <span v-else>{{ t('firewall:vlan:summary', { tag: report.hosts[0].vlan, n: report.hosts[0].guests }) }}</span>
      <ul>
        <li v-for="host of report.hosts" :key="host.id">
          <strong>{{ host.name }}</strong> {{ t(`firewall:vlan:state:${host.state}`) }}
        </li>
      </ul>
      <UiInfo v-if="report.hosts.some(h => h.busy)" accent="muted" wrap>{{ t('firewall:vlan:busy') }}</UiInfo>
      <template v-if="report.canStage || report.canRemove">
        <UiInfo accent="warning" wrap>{{ t('firewall:vlan:maintenance') }}</UiInfo>
        <div v-if="!pending">
          <UiButton
            v-if="report.canStage"
            variant="secondary"
            accent="brand"
            size="small"
            @click="pending = 'stage-shared'"
          >
            {{ t('firewall:vlan:stage') }}
          </UiButton>
          <UiButton
            v-if="report.canRemove"
            variant="secondary"
            accent="danger"
            size="small"
            @click="pending = 'unstage'"
          >
            {{ t('firewall:vlan:remove') }}
          </UiButton>
        </div>
        <div v-else>
          <UiInfo accent="warning" wrap>
            {{
              t(pending === 'unstage' ? 'firewall:vlan:confirm-remove' : 'firewall:vlan:confirm-stage', {
                n: report.hosts.length,
              })
            }}
          </UiInfo>
          <UiButton variant="secondary" accent="brand" size="small" @click="pending = undefined">
            {{ t('cancel') }}
          </UiButton>
          <UiButton variant="primary" accent="danger" size="small" @click="run(pending)">
            {{ t('firewall:vlan:confirm') }}
          </UiButton>
        </div>
      </template>
    </template>
  </div>
</template>

<script setup lang="ts">
import { inspectVlan, prepareVlan, type VlanReport } from '@/modules/vdf/jobs/vdf-vlan.job.ts'
import UiButton from '@core/components/ui/button/UiButton.vue'
import UiInfo from '@core/components/ui/info/UiInfo.vue'
import { onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'

const props = defineProps<{ networkId: string; poolId: string }>()
const { t } = useI18n()
const pending = ref<'stage-shared' | 'unstage'>()
const report = shallowRef<VlanReport>()
const busy = ref(false)
const failed = ref(false)
let generation = 0
function reset() {
  generation++
  pending.value = undefined
  report.value = undefined
  busy.value = failed.value = false
}
onBeforeUnmount(reset)
watch(() => [props.networkId, props.poolId], reset, { flush: 'sync' })
async function run(operation?: 'stage-shared' | 'unstage') {
  if (busy.value) return
  const previous = report.value
  reset()
  const request = generation
  busy.value = true
  try {
    if (operation && previous) {
      await prepareVlan(previous, operation)
      if (request !== generation) return
    }
    const result = await inspectVlan(props.poolId, props.networkId)
    if (request === generation) report.value = result
  } catch {
    if (request === generation) failed.value = true
  } finally {
    if (request === generation) busy.value = false
  }
}
</script>

<style lang="postcss" scoped>
.vlan-check {
  display: flex;
  flex-direction: column;
  gap: 0.8rem;
  overflow-wrap: anywhere;
}
</style>
