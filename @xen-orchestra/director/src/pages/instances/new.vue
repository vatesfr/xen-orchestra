<template>
  <UiLink size="small" to="/instances" icon="fa:angle-left">{{ t('dir:back-to-instances') }}</UiLink>
  <UiTitle>{{ t('dir:create-instance') }}</UiTitle>
  <p class="typo-body-regular muted">{{ portal.currentGroup?.path }} · {{ t('dir:required') }}</p>

  <form v-if="catalog" class="columns" @submit.prevent="submit()">
    <div class="form-column">
      <UiCard>
        <div class="field">
          <UiLabel accent="neutral" for="name" required>{{ t('dir:name') }}</UiLabel>
          <UiInput id="name" v-model="form.name" accent="neutral" :aria-describedby="'name-hint'" />
          <span id="name-hint" class="typo-body-regular-small muted">{{ t('dir:name-hint') }}</span>
        </div>
      </UiCard>

      <UiCard>
        <UiRichRadioButtonGroup :label="t('dir:image')" accent="brand" vertical>
          <UiRichRadioButton
            v-for="image in catalog.images"
            :key="image.id"
            v-model="form.image"
            :value="image.id"
            :description="image.description"
            accent="brand"
            icon="fa:server"
          >
            {{ image.name }}
          </UiRichRadioButton>
        </UiRichRadioButtonGroup>
      </UiCard>

      <UiCard>
        <UiRichRadioButtonGroup :label="t('dir:size')" accent="brand">
          <UiRichRadioButton
            v-for="size in catalog.sizes"
            :key="size.id"
            v-model="form.size"
            :value="size.id"
            :description="
              t('dir:size-detail', { vcpus: size.vcpus, memory: size.memoryGiB, disk: size.diskGiB }, size.vcpus)
            "
            accent="brand"
          >
            {{ size.name }}
          </UiRichRadioButton>
        </UiRichRadioButtonGroup>
      </UiCard>

      <UiCard>
        <UiRichRadioButtonGroup :label="t('dir:storage-tier')" accent="brand">
          <UiRichRadioButton
            v-for="tier in catalog.tiers"
            :key="tier.id"
            v-model="form.tier"
            :value="tier.id"
            :description="tier.description"
            accent="brand"
          >
            {{ tier.name }}
          </UiRichRadioButton>
        </UiRichRadioButtonGroup>
      </UiCard>

      <UiCard>
        <UiRichRadioButtonGroup :label="t('dir:network')" accent="brand">
          <UiRichRadioButton
            v-for="network in catalog.networks"
            :key="network.id"
            v-model="form.network"
            :value="network.id"
            accent="brand"
            icon="fa:network-wired"
          >
            {{ network.name }}
          </UiRichRadioButton>
        </UiRichRadioButtonGroup>
        <div class="field">
          <UiTextarea v-model="form.sshKeys" accent="neutral">
            {{ t('dir:ssh-keys') }}
            <template #info>{{ t('dir:ssh-keys-hint') }}</template>
          </UiTextarea>
        </div>
        <div class="field">
          <UiLabel accent="neutral" for="login">{{ t('dir:login') }}</UiLabel>
          <UiInput id="login" v-model="form.login" accent="neutral" />
        </div>
        <div class="field">
          <UiLabel accent="neutral" for="password">{{ t('dir:password') }}</UiLabel>
          <UiInput
            id="password"
            v-model="form.password"
            accent="neutral"
            type="password"
            :aria-describedby="'password-hint'"
          />
          <span id="password-hint" class="typo-body-regular-small muted">{{ t('dir:password-hint') }}</span>
        </div>
      </UiCard>
    </div>

    <aside class="summary-column" :aria-label="t('dir:summary')">
      <UiCard>
        <UiCardTitle>{{ t('dir:summary') }}</UiCardTitle>
        <VtsKeyFigure
          :label="t('dir:cost-estimated')"
          :value="formatMoney(monthly, portal.currency)"
          :unit="'/ mois'"
          accent="neutral"
          size="large"
        >
          <template #footnote>{{ t('dir:per-hour', { price: formatMoney(hourly, portal.currency, 4) }) }}</template>
        </VtsKeyFigure>
        <span class="typo-body-regular-small muted">{{ t('dir:estimate-hint') }}</span>
        <UiAlert v-if="error" accent="danger">{{ error }}</UiAlert>
        <UiButton
          :busy="busy"
          :disabled="!canCreate"
          accent="brand"
          left-icon="fa:plus"
          size="medium"
          type="submit"
          variant="primary"
        >
          {{ busy ? t('dir:creating') : t('dir:create') }}
        </UiButton>
        <UiLink size="small" to="/instances">{{ t('dir:cancel') }}</UiLink>
      </UiCard>
    </aside>
  </form>
</template>

<script lang="ts" setup>
import { formatMoney } from '@/shared/format.ts'
import { usePortalStore } from '@/stores/portal.store.ts'
import VtsKeyFigure from '@core/components/key-figure/VtsKeyFigure.vue'
import UiAlert from '@core/components/ui/alert/UiAlert.vue'
import UiButton from '@core/components/ui/button/UiButton.vue'
import UiCard from '@core/components/ui/card/UiCard.vue'
import UiCardTitle from '@core/components/ui/card-title/UiCardTitle.vue'
import UiInput from '@core/components/ui/input/UiInput.vue'
import UiLabel from '@core/components/ui/label/UiLabel.vue'
import UiLink from '@core/components/ui/link/UiLink.vue'
import UiRichRadioButton from '@core/components/ui/rich-radio-button/UiRichRadioButton.vue'
import UiRichRadioButtonGroup from '@core/components/ui/rich-radio-button-group/UiRichRadioButtonGroup.vue'
import UiTextarea from '@core/components/ui/text-area/UiTextarea.vue'
import UiTitle from '@core/components/ui/title/UiTitle.vue'
import { computed, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'

const HOURS_PER_MONTH = 730
const { t } = useI18n()
const router = useRouter()
const portal = usePortalStore()
const catalog = computed(() => portal.catalog)

const form = reactive({ name: '', image: '', size: '', tier: '', network: '', sshKeys: '', login: '', password: '' })
watch(
  catalog,
  value => {
    if (value !== undefined && form.image === '') {
      form.image = value.images[0]?.id ?? ''
      form.size = value.sizes[0]?.id ?? ''
      form.tier = value.tiers[0]?.id ?? ''
      form.network = value.networks[0]?.id ?? ''
      form.login = value.images[0]?.defaultUser ?? ''
    }
  },
  { immediate: true }
)

const hourly = computed(() => {
  const size = catalog.value?.sizes.find(item => item.id === form.size)
  const rates = catalog.value?.pricing.rates
  if (size === undefined || rates === undefined) {
    return 0
  }
  return (
    size.vcpus * rates.vcpuHour +
    size.memoryGiB * rates.memoryGibHour +
    size.diskGiB * (rates.storageGibHour[form.tier] ?? 0)
  )
})
const monthly = computed(() => hourly.value * HOURS_PER_MONTH)

const busy = ref(false)
const error = ref<string>()
const canCreate = computed(
  () => /^[a-z0-9][a-z0-9-]{0,62}$/.test(form.name) && form.image !== '' && form.size !== '' && !busy.value
)

async function submit() {
  busy.value = true
  error.value = undefined
  try {
    const id = await portal.create({
      name: form.name,
      image: form.image,
      size: form.size,
      tier: form.tier,
      network: form.network,
      sshKeys: form.sshKeys
        .split('\n')
        .map(line => line.trim())
        .filter(Boolean),
      login: form.login,
      password: form.password === '' ? undefined : form.password,
    })
    await router.push(`/instances/${id}`)
  } catch (err) {
    error.value = (err as Error).message
  } finally {
    busy.value = false
  }
}
</script>

<style lang="postcss" scoped>
.muted {
  color: var(--color-neutral-txt-secondary);
}

p.muted {
  margin: -1.6rem 0 0;
}

.columns {
  display: grid;
  grid-template-columns: minmax(0, 2fr) minmax(30rem, 1fr);
  gap: 1.6rem;
  align-items: start;

  @media (--small-or-medium) {
    grid-template-columns: minmax(0, 1fr);
  }
}

.form-column {
  display: flex;
  flex-direction: column;
  gap: 1.6rem;
}

.summary-column {
  position: sticky;
  top: 0;
}

.field {
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
}
</style>
