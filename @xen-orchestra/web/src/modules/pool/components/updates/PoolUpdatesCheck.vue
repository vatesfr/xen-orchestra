<template>
  <div class="pool-updates-check">
    <UiInfo :accent="CHECK_ACCENTS[check.result]" wrap>
      {{ label }}
    </UiInfo>
    <p v-if="check.id === 'vmsInvalidHvmSerial' && objects.length > 0" class="typo-body-regular-small">
      {{ t('rolling-update:check:vms-invalid-hvm-serial-help') }}
    </p>
    <ul v-if="objects.length > 0" class="objects typo-body-regular-small">
      <li v-for="object in objects" :key="object.key">
        <UiLink v-if="object.link !== undefined" v-bind="object.link" size="small">
          {{ object.name }}
        </UiLink>
        <template v-else>{{ object.name }}</template>
        <template v-if="object.reason !== undefined">{{ `: ${object.reason}` }}</template>
        <template v-if="object.hvmSerial !== undefined">
          {{ ` (${object.id}): ${object.hvmSerial.field}:hvm_serial = "${object.hvmSerial.value}"` }}
          <VtsCodeSnippet v-for="command in object.hvmSerial.commands" :key="command" :content="command" copy>
            <span class="command">{{ command }}</span>
          </VtsCodeSnippet>
        </template>
      </li>
    </ul>
  </div>
</template>

<script lang="ts" setup>
import { useXoHostCollection } from '@/modules/host/remote-resources/use-xo-host-collection.ts'
import { usePoolRollingUpdateLabels } from '@/modules/pool/composables/use-pool-rolling-update-labels.composable.ts'
import type { FrontXoPool } from '@/modules/pool/remote-resources/use-xo-pool-collection.ts'
import { useXoScheduleCollection } from '@/modules/schedule/remote-resources/use-xo-schedule-collection.ts'
import { useXoVmCollection } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import { useXoRoutes } from '@/shared/remote-resources/use-xo-routes.ts'
import VtsCodeSnippet from '@core/components/code-snippet/VtsCodeSnippet.vue'
import UiInfo, { type InfoAccent } from '@core/components/ui/info/UiInfo.vue'
import UiLink from '@core/components/ui/link/UiLink.vue'
import type { PoolRollingUpdatePrecheck, PoolRollingUpdatePrecheckObject } from '@vates/types'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { RouteLocationRaw } from 'vue-router'

const { check, pool } = defineProps<{
  check: PoolRollingUpdatePrecheck
  pool: FrontXoPool
}>()

const CHECK_ACCENTS: Record<PoolRollingUpdatePrecheck['result'], InfoAccent> = {
  passed: 'success',
  info: 'info',
  blocking: 'danger',
}

const { t } = useI18n()

const { getHostById } = useXoHostCollection()

const { getVmById } = useXoVmCollection()

const { getScheduleById } = useXoScheduleCollection()

const { buildXo5Route } = useXoRoutes()

const { getCheckLabel, getReasonLabel } = usePoolRollingUpdateLabels()

const label = computed(() => getCheckLabel(check.id))

function getObjectName(object: PoolRollingUpdatePrecheckObject) {
  switch (object.type) {
    case 'host':
      return getHostById(object.id)?.name_label ?? object.id
    case 'VM':
      return getVmById(object.id)?.name_label ?? object.id
    case 'pool':
      return pool.name_label
    case 'schedule': {
      const schedule = getScheduleById(object.id)

      return schedule === undefined ? object.id : schedule.name || t('untitled')
    }
    default:
      return object.id
  }
}

function getObjectLink(
  object: PoolRollingUpdatePrecheckObject
): { to: RouteLocationRaw } | { href: string | undefined } | undefined {
  switch (object.type) {
    case 'host':
      return { to: { name: '/host/[id]/dashboard', params: { id: object.id } } }
    case 'VM':
      return { to: { name: '/vm/[id]/dashboard', params: { id: object.id } } }
    // the schedules are managed in XO 5
    case 'schedule':
      return getScheduleById(object.id) === undefined ? undefined : { href: buildXo5Route('/backup/overview') }
    default:
      return undefined
  }
}

const objects = computed(() =>
  check.objects.map(object => ({
    key: `${object.type}/${object.id}`,
    id: object.id,
    name: getObjectName(object),
    link: getObjectLink(object),
    reason: object.reason === undefined ? undefined : getReasonLabel(object.reason),
    hvmSerial: object.type === 'VM' ? object.hvmSerial : undefined,
  }))
)
</script>

<style lang="postcss" scoped>
.pool-updates-check {
  display: flex;
  flex-direction: column;
  gap: 0.8rem;

  .objects {
    padding-inline-start: 2.4rem;
    color: var(--color-neutral-txt-secondary);
  }

  /* a command must be readable in full before it is run */
  .command {
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
}
</style>
