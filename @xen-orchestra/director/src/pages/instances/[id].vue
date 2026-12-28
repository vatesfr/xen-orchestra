<template>
  <UiLink size="small" to="/instances" icon="fa:angle-left">{{ t('dir:back-to-instances') }}</UiLink>
  <VtsStateHero v-if="instance === undefined && !failed" format="page" size="medium" type="busy" />
  <VtsStateHero v-else-if="instance === undefined" format="page" size="medium" type="not-found" />
  <template v-else>
    <UiTitle>
      {{ instance.name_label }}
      <template #action>
        <div role="group" :aria-label="t('dir:actions')" class="actions">
          <UiButton
            v-if="!isRunning"
            :busy="busyAction === 'start'"
            accent="brand"
            left-icon="fa:play"
            size="medium"
            variant="secondary"
            @click="act('start')"
            >{{ t('dir:start') }}</UiButton
          >
          <UiButton
            v-if="isRunning"
            :busy="busyAction === 'clean_shutdown'"
            accent="brand"
            left-icon="fa:stop"
            size="medium"
            variant="secondary"
            @click="act('clean_shutdown')"
            >{{ t('dir:stop') }}</UiButton
          >
          <UiButton
            v-if="isRunning"
            :busy="busyAction === 'clean_reboot'"
            accent="brand"
            left-icon="fa:rotate-left"
            size="medium"
            variant="secondary"
            @click="act('clean_reboot')"
            >{{ t('dir:reboot') }}</UiButton
          >
          <UiButton
            :busy="busyAction === 'snapshot'"
            accent="brand"
            left-icon="fa:camera"
            size="medium"
            variant="secondary"
            @click="act('snapshot')"
            >{{ t('dir:snapshot') }}</UiButton
          >
          <UiButton
            :busy="busyAction === 'delete'"
            accent="danger"
            left-icon="fa:trash"
            size="medium"
            variant="secondary"
            @click="remove()"
            >{{ t('dir:delete') }}</UiButton
          >
        </div>
      </template>
    </UiTitle>
    <UiAlert v-if="actionError" accent="danger">{{ actionError }}</UiAlert>

    <UiCard>
      <UiCardTitle>{{ t('dir:console') }}</UiCardTitle>
      <UiInfo accent="locked" wrap>{{ t('dir:console-token') }}</UiInfo>
      <div v-if="isRunning" class="console">
        <VtsLayoutConsole>
          <VtsRemoteConsole
            ref="console-element"
            :url="consoleUrl"
            :is-console-available="true"
            @clipboard="clipboardText = $event"
          />
          <template #actions>
            <VtsActionsConsole :send-ctrl-alt-del="sendCtrlAltDel" />
            <VtsDivider type="stretch" />
            <VtsClipboardConsole
              v-model="clipboardText"
              :is-console-connected="isConsoleConnected"
              :send-to-console="sendToConsole"
            />
          </template>
        </VtsLayoutConsole>
      </div>
      <UiInfo v-else accent="info" wrap>{{ t('dir:console-stopped') }}</UiInfo>
      <span class="typo-body-regular-small muted">{{ t('dir:console-alternative') }}</span>
    </UiCard>

    <div class="columns">
      <div class="main-column">
        <UiCard v-if="isRunning">
          <UiCardTitle>{{ t('dir:stats') }}</UiCardTitle>
          <div class="stats">
            <VtsLinearChart
              :data="cpuSeries"
              :max-value="100"
              :value-formatter="value => `${formatNumber(value ?? 0)} %`"
              time-format="%H:%M"
            />
          </div>
        </UiCard>
      </div>

      <div class="side-column">
        <UiCard>
          <UiCardTitle>{{ t('dir:details') }}</UiCardTitle>
          <dl class="details">
            <div>
              <dt>{{ t('dir:state') }}</dt>
              <dd>{{ STATE_LABEL[instance.power_state] ?? instance.power_state }}</dd>
            </div>
            <div>
              <dt>{{ t('dir:group') }}</dt>
              <dd>{{ portal.currentGroup?.path }}</dd>
            </div>
            <div>
              <dt>{{ t('dir:size') }}</dt>
              <dd>{{ instance.CPUs.number }} vCPU · {{ formatGiB(allocatedMemory(instance)) }}</dd>
            </div>
            <div>
              <dt>{{ t('dir:ip') }}</dt>
              <dd>{{ instance.mainIpAddress ?? t('dir:waiting-ip') }}</dd>
            </div>
            <div>
              <dt>{{ t('dir:created-on') }}</dt>
              <dd>{{ instance.creation?.date ? formatDate(instance.creation.date) : '-' }}</dd>
            </div>
          </dl>
        </UiCard>
        <UiCard v-if="instance.mainIpAddress">
          <UiCardTitle>{{ t('dir:ssh') }}</UiCardTitle>
          <VtsCodeSnippet :content="`ssh debian@${instance.mainIpAddress}`" copy />
        </UiCard>
      </div>
    </div>
  </template>
</template>

<script lang="ts" setup>
import { api } from '@/shared/api.ts'
import { allocatedMemory, formatDate, formatGiB, formatNumber, STATE_LABEL } from '@/shared/format.ts'
import type { Instance } from '@/shared/types.ts'
import { usePortalStore } from '@/stores/portal.store.ts'
import VtsCodeSnippet from '@core/components/code-snippet/VtsCodeSnippet.vue'
import VtsActionsConsole from '@core/components/console/VtsActionsConsole.vue'
import VtsClipboardConsole from '@core/components/console/VtsClipboardConsole.vue'
import VtsLayoutConsole from '@core/components/console/VtsLayoutConsole.vue'
import VtsRemoteConsole from '@core/components/console/VtsRemoteConsole.vue'
import VtsDivider from '@core/components/divider/VtsDivider.vue'
import VtsLinearChart from '@core/components/linear-chart/VtsLinearChart.vue'
import VtsStateHero from '@core/components/state-hero/VtsStateHero.vue'
import UiAlert from '@core/components/ui/alert/UiAlert.vue'
import UiButton from '@core/components/ui/button/UiButton.vue'
import UiCard from '@core/components/ui/card/UiCard.vue'
import UiCardTitle from '@core/components/ui/card-title/UiCardTitle.vue'
import UiInfo from '@core/components/ui/info/UiInfo.vue'
import UiLink from '@core/components/ui/link/UiLink.vue'
import UiTitle from '@core/components/ui/title/UiTitle.vue'
import { useRemoteConsole } from '@core/composables/remote-console.composable.ts'
import type { LinearChartData } from '@core/types/chart.ts'
import { computed, onMounted, ref, useTemplateRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'

const { t } = useI18n()
const route = useRoute('/instances/[id]')
const router = useRouter()
const portal = usePortalStore()

const instance = ref<Instance>()
const failed = ref(false)
const stats = ref<{ endTimestamp: number; interval: number; stats: { cpuUsage?: (number | null)[] } }>()
const busyAction = ref<string>()
const actionError = ref<string>()

const isRunning = computed(() => instance.value?.power_state === 'Running')

// Director relays the websocket to XO with the user's own token (périmètre v1 §4.2)
const consoleUrl = computed(
  () => new URL(`/api/console/${route.params.id}`, window.location.origin.replace(/^http/, 'ws'))
)
const { clipboardText, isConsoleConnected, sendCtrlAltDel, sendToConsole } = useRemoteConsole(
  useTemplateRef('console-element')
)

const cpuSeries = computed<LinearChartData>(() => {
  const values = stats.value?.stats.cpuUsage ?? []
  const { endTimestamp = 0, interval = 60 } = stats.value ?? {}
  return [
    {
      label: 'CPU',
      data: values.map((value, index) => ({
        timestamp: (endTimestamp - interval * (values.length - 1 - index)) * 1000,
        value,
      })),
    },
  ]
})

async function load() {
  try {
    instance.value = await api<Instance>(`/instances/${route.params.id}`)
    if (isRunning.value) {
      stats.value = await api<NonNullable<typeof stats.value>>(`/instances/${route.params.id}/stats`).catch(
        () => undefined
      )
    }
  } catch {
    failed.value = true
  }
}

async function act(action: string) {
  busyAction.value = action
  actionError.value = undefined
  try {
    await portal.act(route.params.id, action)
    await load()
  } catch (err) {
    // XO's refusal is shown as such (périmètre v1 §6.3)
    actionError.value = (err as Error).message
  } finally {
    busyAction.value = undefined
  }
}

async function remove() {
  if (instance.value === undefined || !window.confirm(t('dir:confirm-delete', { name: instance.value.name_label }))) {
    return
  }
  busyAction.value = 'delete'
  actionError.value = undefined
  try {
    await portal.remove(route.params.id)
    await router.push('/instances')
  } catch (err) {
    actionError.value = (err as Error).message
  } finally {
    busyAction.value = undefined
  }
}

onMounted(load)
</script>

<style lang="postcss" scoped>
.muted {
  color: var(--color-neutral-txt-secondary);
}

.actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.8rem;
}

.columns {
  display: grid;
  grid-template-columns: minmax(0, 2fr) minmax(28rem, 1fr);
  gap: 1.6rem;
  align-items: start;

  @media (--small-or-medium) {
    grid-template-columns: minmax(0, 1fr);
  }
}

.main-column,
.side-column {
  display: flex;
  flex-direction: column;
  gap: 1.6rem;
}

.console {
  height: 64rem;
}

.stats {
  height: 20rem;
}

.details {
  margin: 0;
  display: flex;
  flex-direction: column;
  gap: 1.2rem;

  div {
    display: flex;
    justify-content: space-between;
    gap: 1.6rem;
  }

  dt {
    color: var(--color-neutral-txt-secondary);
  }

  dd {
    margin: 0;
    text-align: end;
  }
}
</style>
