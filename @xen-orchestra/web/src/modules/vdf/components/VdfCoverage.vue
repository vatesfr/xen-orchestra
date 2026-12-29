<template>
  <UiCard v-if="rows.length">
    <UiCardTitle>
      {{ t('firewall:coverage:title', { n: confirmed, total: rows.length }) }}
      <template #description>{{ t('firewall:coverage:hint') }}</template>
    </UiCardTitle>
    <VtsTable>
      <thead>
        <tr>
          <VtsHeaderCell v-for="col of columns" :key="col">{{ t(`firewall:coverage:${col}`) }}</VtsHeaderCell>
        </tr>
      </thead>
      <tbody>
        <VtsRow v-for="row of visible" :key="row.id">
          <UiTableCell :title="row.id">{{ [row.vm, row.device, row.network].join(' · ') }}</UiTableCell>
          <UiTableCell>{{ row.host }}</UiTableCell>
          <UiTableCell>{{ [t(`firewall:coverage:${row.intent}`), ...row.names].join(' · ') }}</UiTableCell>
          <UiTableCell>
            <details v-if="row.hint">
              <summary>{{ t(`firewall:coverage:${row.evidence}`) }}</summary>
              {{ row.hint }}
            </details>
            <template v-else>{{ t(`firewall:coverage:${row.evidence}`) }}</template>
          </UiTableCell>
          <UiTableCell>{{ row.lock }} {{ row.untrusted ? t('firewall:coverage:untrusted') : '' }}</UiTableCell>
          <UiTableCell :title="row.versions">{{ row.short }}</UiTableCell>
          <UiTableCell>{{ row.at }}</UiTableCell>
        </VtsRow>
      </tbody>
    </VtsTable>
    <UiButton
      v-if="rows.length > size"
      variant="tertiary"
      accent="brand"
      size="small"
      @click="page = (current + 1) % pages"
    >
      {{ t('firewall:coverage:next', { n: current + 1, total: pages }) }}
    </UiButton>
  </UiCard>
</template>

<script setup lang="ts">
import type { VdfInterface } from '@/modules/vdf/composables/vdf-interfaces.composable.ts'
import type { VdfDocument } from '@/modules/vdf/types.ts'
import { coverageIntent, coverageEvidence, type CoverageHost } from '@/modules/vdf/utils/vdf-coverage.util.ts'
import type { FrontXoVm } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import VtsHeaderCell from '@core/components/table/cells/VtsHeaderCell.vue'
import VtsRow from '@core/components/table/VtsRow.vue'
import VtsTable from '@core/components/table/VtsTable.vue'
import UiButton from '@core/components/ui/button/UiButton.vue'
import UiCard from '@core/components/ui/card/UiCard.vue'
import UiCardTitle from '@core/components/ui/card-title/UiCardTitle.vue'
import UiTableCell from '@core/components/ui/table-cell/UiTableCell.vue'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'

const props = defineProps<{
  vms: FrontXoVm[]
  interfacesOf: (vm: FrontXoVm) => VdfInterface[]
  hostOf: (vm: FrontXoVm) => CoverageHost | undefined
  document: VdfDocument
  revision?: string
  docId: string
}>()
const { t } = useI18n()
const columns = ['vif', 'host', 'intent', 'report', 'ip', 'version', 'at'] as const
const size = 15
const page = ref(0)
const rows = computed(() => {
  const lookup = new Map<CoverageHost | undefined, ReturnType<typeof coverageEvidence>>()
  return props.vms
    .flatMap(vm => {
      const host = props.hostOf(vm)
      if (!lookup.has(host)) lookup.set(host, coverageEvidence(host, props.revision))
      const check = lookup.get(host)!
      const status = host?.status
      const versions = [props.revision ?? props.docId, props.revision ? status?.appliedRevision : status?.doc].map(
        v => v || '—'
      )
      return props.interfacesOf(vm).map(({ vif, network, lock, netTags, untrusted }) => {
        const names: string[] = []
        const intent = coverageIntent(props.document, vm.tags, network ? netTags : undefined, names)
        const evidence = !vif.attached
          ? 'detached'
          : network?.other_config?.['vdf:strict'] === 'true'
            ? 'strict'
            : lock === 'disabled'
              ? 'disabled'
              : intent === 'enforce'
                ? check(vif.id)
                : 'na'
        return {
          vm: vm.name_label,
          id: vif.id,
          device: vif.device,
          network: network?.name_label ?? '?',
          host: host?.host.name_label ?? '?',
          names,
          hint:
            evidence === 'error' ||
            evidence === 'stale' ||
            evidence === 'behind' ||
            evidence === 'rejected' ||
            evidence === 'unknown'
              ? t(`firewall:host-state:${evidence}:hint`)
              : evidence === 'partial' || evidence === 'pending' || evidence === 'unverified' || evidence === 'strict'
                ? t(`firewall:coverage:${evidence}:hint`)
                : undefined,
          intent,
          evidence,
          lock,
          untrusted,
          versions: versions.join(' / '),
          short: versions.map(v => v.slice(0, 8)).join(' / '),
          at: status?.lastLoop ?? status?.heartbeat ?? '—',
        }
      })
    })
    .sort((a, b) => Number(a.evidence === 'confirmed') - Number(b.evidence === 'confirmed'))
})
const confirmed = computed(() => rows.value.filter(r => r.evidence === 'confirmed').length)
const pages = computed(() => Math.ceil(rows.value.length / size))
const current = computed(() => Math.min(page.value, Math.max(0, pages.value - 1)))
const visible = computed(() => rows.value.slice(current.value * size, (current.value + 1) * size))
</script>
