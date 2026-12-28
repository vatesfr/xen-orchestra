<template>
  <UiAlert v-if="alarms.length > 0" accent="warning">
    {{ t('firewall:admission', { n: alarms.length }, alarms.length) }}
    <template #description>
      <p v-if="bridges">{{ t('firewall:admission:bridge-only') }}</p>
      <p v-for="alarm of alarms" :key="alarm.key">
        <strong>{{ t('firewall:overview:alarm-where', { host: alarm.host, bridge: alarm.bridge }) }}</strong>
        {{ alarm.text }}
      </p>
    </template>
  </UiAlert>
</template>

<script lang="ts" setup>
import { currentHostAlarms, type VdfAlarmHost } from '@/modules/vdf/utils/vdf-status.util.ts'
import UiAlert from '@core/components/ui/alert/UiAlert.vue'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const { hosts, bridges } = defineProps<{
  hosts: VdfAlarmHost[]
  // On a VM page, only its attached bridges on its current host.
  bridges?: ReadonlySet<string>
}>()

const { t } = useI18n()
const alarms = computed(() =>
  currentHostAlarms(hosts, 'admission').filter(alarm => bridges === undefined || bridges.has(alarm.bridge))
)
</script>
