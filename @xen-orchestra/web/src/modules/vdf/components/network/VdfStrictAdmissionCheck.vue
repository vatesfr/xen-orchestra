<template>
  <details class="strict-admission-check" @toggle="expanded = ($event.target as HTMLDetailsElement).open">
    <summary class="typo-body-bold-small">{{ t('firewall:network:strict:check') }}</summary>
    <div v-if="expanded" class="report">
      <UiInfo accent="muted" wrap>{{ t('firewall:network:strict:policy') }}</UiInfo>
      <div v-if="adminId">
        <UiButton variant="secondary" accent="brand" size="small" :busy @click="checkAll">
          {{ t('firewall:network:strict:full:check') }}
        </UiButton>
      </div>
      <UiInfo v-if="errorKey" accent="warning" wrap>{{ t(errorKey) }}</UiInfo>
      <UiInfo v-else-if="busy" accent="muted">{{ t('loading') }}</UiInfo>
      <UiInfo v-else-if="!snapshot && hasVifFetchError" accent="warning" wrap>
        {{ t('firewall:network:strict:error') }}
      </UiInfo>
      <UiInfo v-else-if="!snapshot && (!areVifsReady || areVifsFetching)" accent="muted">{{ t('loading') }}</UiInfo>
      <template v-else>
        <span v-if="snapshot">
          {{
            t('firewall:network:strict:full:scope', {
              n: snapshot.data.total,
              date: formatDateTime(snapshot.receivedAt),
            })
          }}
        </span>
        <span v-else>{{ t('firewall:network:strict:scope') }}</span>
        <VdfVlanAdmission
          v-if="adminId && snapshot?.data.migration?.topology === 'uplink'"
          :network-id="network.id"
          :pool-id="network.$pool"
        />
        <UiInfo v-else-if="!snapshot && report.total === 0" accent="muted" wrap>
          {{ t('firewall:network:strict:empty') }}
        </UiInfo>
        <template v-else>
          <UiInfo :accent="report.blockers.length > 0 ? 'warning' : 'muted'" wrap>
            {{
              t(
                snapshot ? 'firewall:network:strict:full:blocked' : 'firewall:network:strict:blocked',
                { n: report.blockers.length },
                report.blockers.length
              )
            }}
          </UiInfo>
          <span>{{ t('firewall:network:strict:inherited', { n: report.inherited }) }}</span>
          <span>{{ t('firewall:network:strict:excluded', { n: report.excluded }) }}</span>
          <ul v-if="report.blockers.length > 0" class="blockers">
            <li v-for="blocker of report.blockers" :key="'vif' in blocker ? blocker.vif.id : blocker.id">
              <strong v-if="'vif' in blocker">
                {{ getVmById(blocker.vif.$VM)?.name_label }} {{ blocker.vif.MAC || blocker.vif.id }}
              </strong>
              <strong v-else>{{ blocker.id }}</strong>
              {{ t(`firewall:network:strict:${blocker.mode}`) }}
            </li>
          </ul>
        </template>
        <template v-if="snapshot && snapshot.data.migration?.topology !== 'uplink'">
          <strong>{{ t('firewall:network:strict:move:title') }}</strong>
          <UiInfo :accent="snapshot.data.migration?.topology === 'private' ? 'muted' : 'warning'" wrap>
            {{ t(`firewall:network:strict:move:${snapshot.data.migration?.topology ?? 'unknown'}`) }}
          </UiInfo>
          <span v-if="snapshot.data.migration?.blockedVifs">
            {{ t('firewall:network:strict:move:vifs', { n: snapshot.data.migration.blockedVifs }) }}
          </span>
        </template>
      </template>
    </div>
  </details>
</template>

<script lang="ts" setup>
import type { FrontXoNetwork } from '@/modules/network/remote-resources/use-xo-network-collection.ts'
import { useXoCurrentUser } from '@/modules/user/remote-resources/use-xo-current-user.ts'
import VdfVlanAdmission from '@/modules/vdf/components/network/VdfVlanAdmission.vue'
import { checkVifLocking, type StrictAdmissionSnapshot } from '@/modules/vdf/jobs/vdf-strict-admission.job.ts'
import { strictAdmissionCheck } from '@/modules/vdf/utils/vdf-networks.util.ts'
import { useXoVifCollection } from '@/modules/vif/remote-resources/use-xo-vif-collection.ts'
import { useXoVmCollection } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import { ApiError } from '@/shared/error/api.error.ts'
import UiButton from '@core/components/ui/button/UiButton.vue'
import UiInfo from '@core/components/ui/info/UiInfo.vue'
import { formatDateTime } from '@core/utils/time.util.ts'
import { computed, onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'

const { network, adminGranted } = defineProps<{ network: FrontXoNetwork; adminGranted: boolean }>()
const { currentUser } = useXoCurrentUser()
const { t } = useI18n()
const { vifs, areVifsReady, areVifsFetching, hasVifFetchError } = useXoVifCollection()
const { getVmById } = useXoVmCollection()

const expanded = ref(false)
// GET policy refreshes the admin-only lifecycle grant even when a user
// loses admin but retains firewall read access.
const adminId = computed(() =>
  adminGranted && currentUser.value?.permission === 'admin' ? currentUser.value.id : undefined
)
const snapshot = shallowRef<{ data: StrictAdmissionSnapshot; receivedAt: number }>()
const report = computed(() => snapshot.value?.data ?? strictAdmissionCheck(network, vifs.value))
const busy = ref(false)
const errorKey = ref<string>()
let generation = 0

function reset() {
  generation++
  busy.value = false
  errorKey.value = undefined
  snapshot.value = undefined
}

onBeforeUnmount(reset)
watch([adminId, expanded, () => network.id, () => network.$pool, () => network.defaultIsLocked], reset, {
  flush: 'sync',
})

// Discard the snapshot on a local membership or mode change, including
// changes received while the server is reading XAPI. Never poll the pool.
watch(
  () =>
    (busy.value || snapshot.value !== undefined) &&
    JSON.stringify(
      vifs.value
        .filter(vif => vif.$pool === network.$pool && vif.$network === network.id)
        .map(vif => [vif.id, vif.lockingMode])
    ),
  (current, previous) => {
    if (current && previous) {
      reset()
    }
  }
)

async function checkAll() {
  if (!expanded.value || !adminId.value || busy.value) {
    return
  }

  reset()
  const request = generation
  busy.value = true
  try {
    const data = await checkVifLocking(network.$pool, network.id)
    if (request === generation) {
      snapshot.value = { data, receivedAt: Date.now() }
    }
  } catch (error) {
    if (request === generation) {
      const status = error instanceof ApiError ? error.status : undefined
      errorKey.value =
        status === 409
          ? 'firewall:network:strict:full:conflict'
          : status === 403
            ? 'firewall:network:strict:full:forbidden'
            : 'firewall:network:strict:full:error'
    }
  } finally {
    if (request === generation) {
      busy.value = false
    }
  }
}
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
