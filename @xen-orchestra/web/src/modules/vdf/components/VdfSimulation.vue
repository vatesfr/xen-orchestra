<template>
  <div>
    <UiButton :disabled="loading" variant="secondary" accent="brand" size="small" @click="simulate()">
      {{ t('firewall:simulate:run') }}
    </UiButton>
    <UiInfo accent="muted" wrap>{{ t('firewall:simulate:scope') }}</UiInfo>
    <details @toggle="showProbe = ($event.target as HTMLDetailsElement).open">
      <summary>{{ t('firewall:simulate:test') }}</summary>
      <VdfTraceForm
        v-if="showProbe && areInterfacesReady && areVmsReady"
        :vms="vmOptions"
        :initial="{}"
        :busy="loading"
        simulation
        @trace="simulate"
      />
    </details>
    <UiInfo v-if="failed" accent="warning" wrap>{{ t('firewall:simulate:failed') }}</UiInfo>
    <UiInfo v-if="incomplete" accent="warning" wrap>{{ t('firewall:simulate:incomplete') }}</UiInfo>
    <template v-for="host of reports" :key="host.host">
      <UiInfo v-if="host.error || host.checked === undefined" accent="warning" wrap>
        {{ host.hostName }} {{ t('firewall:simulate:failed') }}
      </UiInfo>
      <template v-else>
        <UiInfo :accent="host.denied || host.opened || host.unknown || host.truncated ? 'warning' : 'info'" wrap>
          {{
            t('firewall:simulate:report', {
              host: host.hostName,
              checked: host.checked,
              denied: host.denied,
              opened: host.opened,
              unknown: host.unknown,
            })
          }}
          {{ host.truncated ? t('firewall:simulate:truncated') : '' }}
        </UiInfo>
        <UiInfo v-for="(row, index) of host.changes" :key="index" accent="info" wrap>
          {{
            t('firewall:simulate:decision', {
              previous: t(row.wasAllowed ? 'firewall:action:allow' : 'firewall:action:drop'),
              next: t(row.allow ? 'firewall:action:allow' : 'firewall:action:drop'),
              ...row,
              vm: vmNames.get(row.vm) ?? row.vm,
            })
          }}
        </UiInfo>
      </template>
    </template>
  </div>
</template>

<script setup lang="ts">
import VdfTraceForm from '@/modules/vdf/components/trace/VdfTraceForm.vue'
import { useVdfTraceOptions } from '@/modules/vdf/composables/vdf-trace-options.composable.ts'
import type { VdfTraceRequest, VdfDocument } from '@/modules/vdf/types.ts'
import { serializeDocument } from '@/modules/vdf/utils/vdf-policy.util.ts'
import { useXoVmCollection } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import { fetchPost } from '@/shared/utils/fetch.util.ts'
import UiButton from '@core/components/ui/button/UiButton.vue'
import UiInfo from '@core/components/ui/info/UiInfo.vue'
import { computed, ref, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'

type Report = {
  host: string
  hostName: string
  error?: string
  checked: number
  unknown: number
  denied: number
  opened: number
  truncated: boolean
  changes: {
    src: string
    dst: string
    proto: string
    port: number
    vm: string
    direction: string
    before: number
    after: number
    wasAllowed: boolean
    allow: boolean
  }[]
}
const props = defineProps<{ poolId: string; document: VdfDocument; candidate: string }>()
const { t } = useI18n()
const { vms, areVmsReady } = useXoVmCollection()
const { vmOptions, areInterfacesReady } = useVdfTraceOptions(
  computed(() => vms.value.filter(vm => vm.$pool === props.poolId))
)
const showProbe = ref(false)
const incomplete = ref(false)
const vmNames = computed(() => new Map<string, string>(vms.value.map(vm => [vm.id, vm.name_label])))
const reports = shallowRef<Report[]>([])
const failed = ref(false)
const loading = ref(false)
let generation = 0
watch(
  () => [props.poolId, props.candidate, props.document],
  () => {
    incomplete.value = false
    generation++
    reports.value = []
    failed.value = false
    loading.value = false
  },
  { deep: true }
)
async function simulate(probe?: VdfTraceRequest) {
  incomplete.value = false
  const request = ++generation
  loading.value = true
  reports.value = []
  failed.value = false
  try {
    const result = await fetchPost<{ hosts?: Report[]; document?: string; directions?: string[] }>(
      `plugins/vdf/pools/${props.poolId}/actions/check_policy`,
      { policy: serializeDocument(props.document), simulate: true, probe }
    )
    if (request === generation) {
      if (result.document === props.candidate && result.hosts?.length) {
        const hosts = result.hosts
        incomplete.value =
          probe !== undefined &&
          (!result.directions?.length ||
            result.directions.some(
              direction => hosts.flatMap(h => h.changes ?? []).filter(row => row.direction === direction).length !== 1
            ))
        reports.value = hosts
      } else failed.value = true
    }
  } catch {
    if (request === generation) failed.value = true
  } finally {
    if (request === generation) loading.value = false
  }
}
</script>
