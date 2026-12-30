<template>
  <div v-if="draft || shared || error" class="vdf-shared-draft">
    <UiInfo v-if="error" accent="warning" wrap role="alert">{{ t(error) }}</UiInfo>
    <div v-if="shared" role="status" class="saved">
      {{
        t('firewall:shared:author', { name: shared.author, date: new Date(shared.updatedAt).toLocaleString(locale) })
      }}
    </div>
    <span v-if="identical">{{ t('firewall:shared:current') }}</span>
    <template v-if="pending">
      <span>{{ t(pending.action === 'remove' ? 'firewall:shared:remove-info' : 'firewall:shared:replace-info') }}</span>
      <UiButton size="small" variant="primary" accent="danger" @click="confirm">
        {{ t('firewall:shared:confirm') }}
      </UiButton>
      <UiButton size="small" variant="secondary" accent="brand" @click="pending = undefined">
        {{ t('action:go-back') }}
      </UiButton>
    </template>
    <template v-else>
      <UiButton
        v-if="draft && !identical && (!shared || draft.sharedVersion === shared.version)"
        size="small"
        variant="secondary"
        accent="brand"
        :disabled="busy || !draft.baseDocument || shared === undefined"
        @click="save"
      >
        {{ t(shared ? 'firewall:shared:update' : 'firewall:shared:save') }}
      </UiButton>
      <UiButton
        v-if="shared && !identical"
        size="small"
        variant="secondary"
        accent="brand"
        :disabled="busy"
        @click="load"
      >
        {{ t('firewall:shared:load') }}
      </UiButton>
      <UiButton
        v-if="shared"
        size="small"
        variant="tertiary"
        accent="danger"
        :disabled="busy"
        @click="requestConfirmation('remove')"
      >
        {{ t('firewall:shared:remove') }}
      </UiButton>
      <UiButton v-if="shared || error" size="small" variant="tertiary" accent="brand" :disabled="busy" @click="refresh">
        {{ t('firewall:shared:refresh') }}
      </UiButton>
    </template>
  </div>
</template>

<script lang="ts" setup>
import type { VdfDraft } from '@/modules/vdf/composables/vdf-draft.composable.ts'
import { isGlobalScope } from '@/modules/vdf/utils/vdf-global.util.ts'
import { ApiError } from '@/shared/error/api.error.ts'
import { fetchGet, fetchPost } from '@/shared/utils/fetch.util.ts'
import UiButton from '@core/components/ui/button/UiButton.vue'
import UiInfo from '@core/components/ui/info/UiInfo.vue'
import { isEqual } from 'lodash-es'
import { computed, onBeforeUnmount, onMounted, ref, shallowRef } from 'vue'
import { useI18n } from 'vue-i18n'

type Snapshot = VdfDraft & { version: string; author: string }
type Reply = { draft: Snapshot | null }
const { scopeId, draft } = defineProps<{ scopeId: string; draft?: VdfDraft }>()
const emit = defineEmits<{ adopt: [copy: VdfDraft] }>()
const { t, locale } = useI18n()
const endpoint = 'plugins/vdf/' + (isGlobalScope(scopeId) ? 'global' : 'pools/' + encodeURIComponent(scopeId))
const shared = shallowRef<Snapshot | null>()
const busy = ref(false)
const error = ref<string>()
const pending = shallowRef<{ action: 'remove' | 'load'; version: string; local?: VdfDraft }>()
let mounted = true
onBeforeUnmount(() => {
  mounted = false
})

const identical = computed(
  () =>
    !!draft &&
    !!shared.value &&
    draft.sharedVersion === shared.value.version &&
    draft.baseDocId === shared.value.baseDocId &&
    isEqual(draft.document, shared.value.document) &&
    isEqual(draft.baseDocument, shared.value.baseDocument)
)

async function run(operation: () => Promise<void>) {
  if (busy.value) return
  busy.value = true
  error.value = undefined
  try {
    await operation()
  } catch (e) {
    error.value = e instanceof ApiError && e.status === 409 ? 'firewall:shared:conflict' : 'firewall:shared:failed'
    if (e instanceof ApiError && e.status === 409) shared.value = undefined
  } finally {
    busy.value = false
  }
}

function refresh() {
  return run(async () => {
    shared.value = (await fetchGet<Reply>(endpoint + '/draft')).draft
  })
}
onMounted(refresh)

function save() {
  const local = draft
  if (
    !local?.baseDocument ||
    shared.value === undefined ||
    (shared.value && local.sharedVersion !== shared.value.version)
  )
    return
  const expectedVersion = shared.value?.version ?? ''
  return run(async () => {
    const result = await fetchPost<Reply>(endpoint + '/actions/save_draft', {
      expectedVersion,
      snapshot: JSON.stringify(local),
    })
    shared.value = result.draft
    if (mounted && result.draft && local === draft) emit('adopt', { ...local, sharedVersion: result.draft.version })
  })
}

function requestConfirmation(action: 'remove' | 'load') {
  if (shared.value) pending.value = { action, version: shared.value.version, local: draft }
}

function confirm() {
  const requested = pending.value
  pending.value = undefined
  if (!requested || requested.local !== draft || requested.version !== shared.value?.version) {
    error.value = 'firewall:shared:conflict'
    return
  }
  if (requested.action === 'load') return restore(requested.version)
  return run(async () => {
    await fetchPost<Reply>(endpoint + '/actions/delete_draft', { expectedVersion: requested.version })
    shared.value = null
  })
}

function load() {
  if (draft) requestConfirmation('load')
  else if (shared.value) return restore(shared.value.version)
}

function restore(version: string) {
  const local = draft
  return run(async () => {
    const current = (await fetchGet<Reply>(endpoint + '/draft')).draft
    shared.value = current
    if (!mounted) return
    if (!current || version !== current.version || local !== draft) {
      error.value = 'firewall:shared:conflict'
      return
    }
    const { baseDocId, baseDocument, document, updatedAt } = current
    // Restore the original base for the existing three-way rebase flow.
    emit('adopt', { baseDocId, baseDocument, document, updatedAt, sharedVersion: version })
  })
}
</script>

<style lang="postcss" scoped>
.vdf-shared-draft {
  display: flex;
  align-items: center;
  gap: 0.8rem;
  flex-wrap: wrap;
  padding: 0.8rem 1.6rem;
  .saved {
    overflow-wrap: anywhere;
  }
}
</style>
