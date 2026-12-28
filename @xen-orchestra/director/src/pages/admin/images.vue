<template>
  <UiTitle>{{ t('dir:catalog') }}</UiTitle>
  <UiInfo accent="info" wrap>{{ t('dir:catalog-hint') }}</UiInfo>
  <UiAlert v-if="error" accent="danger">{{ error }}</UiAlert>

  <VtsStateHero v-if="images === undefined" format="page" size="small" type="busy" />
  <VtsStateHero v-else-if="images.length === 0" format="page" size="small" type="no-data">{{
    t('dir:catalog-empty')
  }}</VtsStateHero>

  <UiCard v-for="item in images ?? []" :key="item.image">
    <div class="card-header">
      <UiCardTitle>
        <code>director:image={{ item.image }}</code>
      </UiCardTitle>
      <UiTag :accent="status(item).accent" variant="secondary">{{ status(item).label }}</UiTag>
    </div>

    <div class="copies">
      <span class="typo-body-bold-small">{{ t('dir:copies') }}</span>
      <ul>
        <li v-for="copy in item.copies" :key="copy.template" class="typo-body-regular-small">
          {{ copy.templateName }} · pool {{ copy.pool.slice(0, 8) }} · SR {{ copy.templateSr?.slice(0, 8) ?? '?' }}
          <template v-if="copy.diskBytes"> · {{ formatGiB(copy.diskBytes) }}</template>
        </li>
      </ul>
    </div>

    <form class="profile" @submit.prevent="save(item.image)">
      <div class="field">
        <UiLabel accent="neutral" :for="`name-${item.image}`" required>{{ t('dir:display-name') }}</UiLabel>
        <UiInput :id="`name-${item.image}`" v-model="forms[item.image].name" accent="neutral" />
      </div>
      <div class="field">
        <UiLabel accent="neutral" :for="`user-${item.image}`">{{ t('dir:default-user') }}</UiLabel>
        <UiInput :id="`user-${item.image}`" v-model="forms[item.image].defaultUser" accent="neutral" />
      </div>
      <div class="field">
        <UiLabel accent="neutral" :for="`mem-${item.image}`">{{ t('dir:min-memory') }}</UiLabel>
        <UiInput :id="`mem-${item.image}`" v-model="forms[item.image].minMemoryGiB" accent="neutral" type="number" />
      </div>
      <div class="field">
        <UiLabel accent="neutral" :for="`order-${item.image}`">{{ t('dir:order') }}</UiLabel>
        <UiInput :id="`order-${item.image}`" v-model="forms[item.image].order" accent="neutral" type="number" />
      </div>
      <div class="field wide">
        <UiTextarea v-model="forms[item.image].description" accent="neutral">{{ t('dir:description') }}</UiTextarea>
      </div>
      <div class="actions wide">
        <UiToggle v-model="forms[item.image].enabled">{{ t('dir:published') }}</UiToggle>
        <UiButton :busy="saving === item.image" accent="brand" size="medium" type="submit" variant="primary">{{
          t('dir:save')
        }}</UiButton>
        <span v-if="saved === item.image" class="typo-body-regular-small" role="status">{{ t('dir:saved') }}</span>
      </div>
    </form>
  </UiCard>
</template>

<script lang="ts" setup>
import { api } from '@/shared/api.ts'
import { formatGiB } from '@/shared/format.ts'
import type { AdminImage } from '@/shared/types.ts'
import VtsStateHero from '@core/components/state-hero/VtsStateHero.vue'
import UiAlert from '@core/components/ui/alert/UiAlert.vue'
import UiButton from '@core/components/ui/button/UiButton.vue'
import UiCard from '@core/components/ui/card/UiCard.vue'
import UiCardTitle from '@core/components/ui/card-title/UiCardTitle.vue'
import UiInfo from '@core/components/ui/info/UiInfo.vue'
import UiInput from '@core/components/ui/input/UiInput.vue'
import UiLabel from '@core/components/ui/label/UiLabel.vue'
import UiTag, { type TagAccent } from '@core/components/ui/tag/UiTag.vue'
import UiTextarea from '@core/components/ui/text-area/UiTextarea.vue'
import UiTitle from '@core/components/ui/title/UiTitle.vue'
import UiToggle from '@core/components/ui/toggle/UiToggle.vue'
import { onMounted, reactive, ref } from 'vue'
import { useI18n } from 'vue-i18n'

const { t } = useI18n()

interface ProfileForm {
  name: string
  description: string
  defaultUser: string
  minMemoryGiB: string
  order: string
  enabled: boolean
}

const images = ref<AdminImage[]>()
const forms = reactive<Record<string, ProfileForm>>({})
const error = ref<string>()
const saving = ref<string>()
const saved = ref<string>()

function status(item: AdminImage): { label: string; accent: TagAccent } {
  if (item.profile === undefined) {
    return { label: t('dir:to-describe'), accent: 'warning' }
  }
  return item.profile.enabled
    ? { label: t('dir:published'), accent: 'success' }
    : { label: t('dir:hidden'), accent: 'neutral' }
}

function fill(list: AdminImage[]) {
  for (const item of list) {
    const profile = item.profile
    forms[item.image] = {
      name: profile?.name ?? '',
      description: profile?.description ?? '',
      defaultUser: profile?.defaultUser ?? 'debian',
      minMemoryGiB: String(profile?.minMemoryGiB ?? 1),
      order: String(profile?.order ?? 0),
      enabled: profile?.enabled ?? false,
    }
  }
  images.value = list
}

async function save(image: string) {
  const form = forms[image]
  saving.value = image
  saved.value = undefined
  error.value = undefined
  try {
    const updated = await api<AdminImage>(`/admin/images/${encodeURIComponent(image)}`, {
      method: 'PUT',
      body: { ...form, minMemoryGiB: Number(form.minMemoryGiB), order: Number(form.order) },
    })
    images.value = images.value?.map(item => (item.image === image ? updated : item))
    saved.value = image
  } catch (err) {
    error.value = (err as Error).message
  } finally {
    saving.value = undefined
  }
}

onMounted(async () => {
  try {
    fill(await api<AdminImage[]>('/admin/images'))
  } catch (err) {
    error.value = (err as Error).message
    images.value = []
  }
})
</script>

<style lang="postcss" scoped>
.card-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 1.6rem;
}

.copies ul {
  margin: 0.4rem 0 0;
  padding-inline-start: 2rem;
  color: var(--color-neutral-txt-secondary);
}

.profile {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 1.6rem;

  @media (--small-or-medium) {
    grid-template-columns: minmax(0, 1fr);
  }
}

.field {
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
}

.wide {
  grid-column: 1 / -1;
}

.actions {
  display: flex;
  align-items: center;
  gap: 1.6rem;
}
</style>
