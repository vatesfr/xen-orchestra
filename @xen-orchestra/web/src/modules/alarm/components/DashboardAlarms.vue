<template>
  <UiCard :has-error>
    <UiCardTitle>
      {{ t('alarms') }}
      <UiCounter
        v-if="rawAlarms.length !== 0 && isReady"
        accent="danger"
        size="small"
        variant="primary"
        :value="rawAlarms.length"
      />
    </UiCardTitle>
    <VtsStateHero v-if="!isReady" format="card" type="busy" size="medium" />
    <VtsStateHero v-else-if="rawAlarms.length === 0" format="card" type="all-good" horizontal size="small">
      {{ t('no-alarm-detected') }}
    </VtsStateHero>
    <div v-else class="alarm-list-container" v-bind="containerProps">
      <UiAlarmList v-bind="wrapperProps">
        <UiAlarmItem
          v-for="item in alarmItems"
          :key="item.index"
          :label="item.data.alarm.body.name"
          :value="item.data.value"
          :size="uiStore.isLarge ? 'large' : 'small'"
          :date="item.data.alarm.time"
        >
          <template #link>
            <AlarmLink :type="item.data.alarm.object.type" :uuid="item.data.alarm.object.uuid" />
          </template>
        </UiAlarmItem>
      </UiAlarmList>
    </div>
  </UiCard>
</template>

<script setup lang="ts">
import AlarmLink from '@/modules/alarm/components/AlarmLink.vue'
import type { FrontXoAlarm } from '@/modules/alarm/remote-resources/use-xo-alarm-collection.ts'
import VtsStateHero from '@core/components/state-hero/VtsStateHero.vue'
import UiAlarmItem from '@core/components/ui/alarm-item/UiAlarmItem.vue'
import UiAlarmList from '@core/components/ui/alarm-list/UiAlarmList.vue'
import UiCard from '@core/components/ui/card/UiCard.vue'
import UiCardTitle from '@core/components/ui/card-title/UiCardTitle.vue'
import UiCounter from '@core/components/ui/counter/UiCounter.vue'
import { useAlarmValueFormatter } from '@core/composables/alarm-value-formatter.composable.ts'
import { useUiStore } from '@core/stores/ui.store.ts'
import { useVirtualList } from '@vueuse/core'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const { alarms: rawAlarms } = defineProps<{
  alarms: FrontXoAlarm[]
  isReady: boolean
  hasError?: boolean
}>()

const { t } = useI18n()

const formatAlarmValue = useAlarmValueFormatter()

const uiStore = useUiStore()

const {
  list: alarmItems,
  containerProps,
  wrapperProps,
} = useVirtualList(
  computed(() =>
    rawAlarms.map(alarm => ({
      alarm,
      value: alarm.body.value === undefined ? undefined : formatAlarmValue(alarm.body.unit, Number(alarm.body.value)),
    }))
  ),
  { itemHeight: () => (uiStore.isLarge ? 42 : 71) }
)
</script>

<style lang="postcss" scoped>
.alarm-list-container {
  overflow: auto;
  margin-inline: -2.4rem;
  margin-block-end: -1.2rem;
}
</style>
