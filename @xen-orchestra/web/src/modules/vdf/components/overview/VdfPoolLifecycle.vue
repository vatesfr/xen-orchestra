<template>
  <UiAlert v-if="disabled" accent="warning">
    {{ t(policy?.docId ? 'firewall:lifecycle:partial' : 'firewall:lifecycle:disabled') }}
    <template #description>
      <p v-if="disabled.disabledAt">
        {{ t('firewall:lifecycle:archived', { date: formatDateTime(disabled.disabledAt) }) }}
      </p>
      <p>{{ t('firewall:lifecycle:disabled:info') }}</p>
      <p v-if="!disabled.canRestore">{{ t('firewall:lifecycle:unavailable') }} {{ disabled.error }}</p>
      <UiButton v-if="change" variant="secondary" accent="brand" size="small" :busy @click="confirm()">
        {{ t('firewall:lifecycle:restore') }}
      </UiButton>
    </template>
  </UiAlert>
  <div v-else-if="change">
    <UiButton variant="secondary" accent="danger" size="small" :busy @click="confirm()">
      {{ t('firewall:lifecycle:disable') }}
    </UiButton>
  </div>
  <UiAlert v-if="error" accent="danger">{{ error }}</UiAlert>
</template>

<script lang="ts" setup>
import type { FrontXoPool } from '@/modules/pool/remote-resources/use-xo-pool-collection.ts'
import { useVdfLifecycleJob, type VdfLifecycleChange } from '@/modules/vdf/jobs/vdf-lifecycle.job.ts'
import type { VdfPublishedPolicy } from '@/modules/vdf/types.ts'
import UiAlert from '@core/components/ui/alert/UiAlert.vue'
import UiButton from '@core/components/ui/button/UiButton.vue'
import { useOverlay } from '@core/packages/overlay/use-overlay.ts'
import { formatDateTime } from '@core/utils/time.util.ts'
import { isEqual } from 'lodash-es'
import { computed, onBeforeUnmount, ref } from 'vue'
import { useI18n } from 'vue-i18n'

const { pool, policy, unavailable, refresh } = defineProps<{
  pool: FrontXoPool
  policy?: VdfPublishedPolicy
  unavailable: boolean
  refresh: () => Promise<void>
}>()

const { t } = useI18n()
const disabled = computed(() => policy?.disabled)

const change = computed<VdfLifecycleChange | undefined>(() => {
  if (unavailable || policy?.canManageLifecycle !== true || policy.global?.owner) {
    return undefined
  }

  const poolId = pool.id
  const revision = policy.global?.revision ?? 0
  if (policy.disabled) {
    if (policy.disabled.canRestore && policy.disabled.id) {
      return { poolId, revision, action: 'restore', id: policy.disabled.id }
    }
  } else if (policy.docId && policy.document) {
    return { poolId, revision, action: 'disable', expectedDocId: policy.docId }
  }
  return undefined
})

const { open } = useOverlay({
  component: () => import('@/modules/vdf/components/VdfConfirmModal.vue'),
  events: { onConfirm: true, onCancel: true },
})

const { run, isRunning } = useVdfLifecycleJob(change)
const error = ref<string>()
const pending = ref(false)
const busy = computed(() => pending.value || isRunning.value)

let unmounted = false
onBeforeUnmount(() => {
  unmounted = true
})

async function confirm() {
  const shown = change.value
  if (shown === undefined || busy.value) {
    return
  }

  error.value = undefined
  const name = pool.name_label
  const docId = policy?.docId
  const response = await open({
    props: {
      accent: shown.action === 'disable' ? 'danger' : 'warning',
      icon: 'fa:shield',
      title: t(`firewall:lifecycle:${shown.action}:title`, { pool: name }),
      message: t(`firewall:lifecycle:${shown.action}:message`),
      confirmLabel: t(`firewall:lifecycle:${shown.action}`),
    },
  })

  if (unmounted || response.event !== 'onConfirm' || busy.value) {
    return
  }

  // Never apply a confirmation to another pool, archive or revision. The
  // server also checks these identifiers against its current state.
  if (name !== pool.name_label || docId !== policy?.docId || !isEqual(shown, change.value)) {
    error.value = t('firewall:lifecycle:conflict')
    return
  }

  pending.value = true
  try {
    await run()
  } catch (reason) {
    error.value = reason instanceof Error ? reason.message : String(reason)
  } finally {
    await refresh()
    pending.value = false
  }
}
</script>
