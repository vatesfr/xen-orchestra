<template>
  <UiLink size="small" to="/instances" icon="fa:angle-left">{{ t('dir:instances') }}</UiLink>
  <UiTitle>{{ t('dir:create-instance') }}</UiTitle>
  <p class="typo-body-regular subtitle">{{ t('dir:create-instance-subtitle') }}</p>

  <div class="columns">
    <div class="form-column">
      <!-- 1. Image -->
      <UiCard>
        <UiCardTitle>
          <span class="step"
            ><UiCounter value="1" accent="brand" size="small" variant="primary" /> {{ t('dir:image') }}</span
          >
          <template #description>{{ t('dir:image-description', { provider: tenant.branding.name }) }}</template>
        </UiCardTitle>
        <UiRichRadioButtonGroup accent="brand" vertical>
          <UiRichRadioButton
            v-for="{ image, versions } in tenant.projectImages"
            :key="image.id"
            v-model="form.imageId"
            :value="image.id"
            :icon="image.os === 'windows' ? 'fa:desktop' : 'fa:server'"
            :tag="versions[0].label.split(' ')[0]"
            :description="image.description"
            accent="brand"
          >
            {{ image.name }}
          </UiRichRadioButton>
        </UiRichRadioButtonGroup>
        <UiRadioButtonGroup
          v-if="selectedImage && selectedImage.versions.length > 1"
          :label="t('dir:other-versions')"
          accent="brand"
          gap="wide"
        >
          <UiRadioButton
            v-for="version in selectedImage.versions"
            :key="version.id"
            v-model="form.imageVersionId"
            :value="version.id"
            accent="brand"
          >
            {{ version.label }}
            <UiTag v-if="version.state === 'current'" accent="success" variant="secondary">{{
              t('dir:current-version')
            }}</UiTag>
          </UiRadioButton>
        </UiRadioButtonGroup>
      </UiCard>

      <!-- 2. Size -->
      <UiCard>
        <div class="card-header">
          <UiCardTitle>
            <span class="step"
              ><UiCounter value="2" accent="brand" size="small" variant="primary" /> {{ t('dir:size') }}</span
            >
            <template #description>{{ t('dir:size-description') }}</template>
          </UiCardTitle>
          <div class="families">
            <UiButton
              v-for="family in FAMILIES"
              :key="family"
              :variant="family === selectedFamily ? 'primary' : 'tertiary'"
              accent="brand"
              size="small"
              @click="selectedFamily = family"
            >
              {{ t(`dir:family-${family}`) }}
            </UiButton>
          </div>
        </div>
        <VtsTable>
          <thead>
            <tr>
              <VtsHeaderCell>{{ t('dir:plan') }}</VtsHeaderCell>
              <VtsHeaderCell>{{ t('dir:vcpu') }}</VtsHeaderCell>
              <VtsHeaderCell>{{ t('dir:memory') }}</VtsHeaderCell>
              <VtsHeaderCell>{{ t('dir:disk') }}</VtsHeaderCell>
              <VtsHeaderCell>{{ t('dir:tier') }}</VtsHeaderCell>
              <VtsHeaderCell>{{ t('dir:price') }}</VtsHeaderCell>
            </tr>
          </thead>
          <tbody>
            <VtsRow
              v-for="offering in familyOfferings"
              :key="offering.id"
              :selected="offering.id === form.offeringId"
              class="offering-row"
              @click="form.offeringId = offering.id"
            >
              <UiTableCell>
                <UiRadioButton v-model="form.offeringId" :value="offering.id" accent="brand">{{
                  offering.name
                }}</UiRadioButton>
              </UiTableCell>
              <VtsNumberCell>{{ offering.vcpus }}</VtsNumberCell>
              <VtsNumberCell unit="GiB">{{ offering.memoryGiB }}</VtsNumberCell>
              <VtsNumberCell unit="GiB">{{ offering.diskGiB }}</VtsNumberCell>
              <VtsTagCell :tag="tenant.vmClassById(offering.vmClassId).name" accent="info" />
              <VtsNumberCell>
                <strong>{{
                  t('dir:per-month', {
                    price: formatMoney(tenant.offeringHourRate(offering) * HOURS_PER_MONTH, tenant.currency),
                  })
                }}</strong>
                <span class="typo-body-regular-small muted">
                  · {{ formatRate(tenant.offeringHourRate(offering), tenant.currency) }}</span
                >
              </VtsNumberCell>
            </VtsRow>
          </tbody>
        </VtsTable>
        <UiInfo v-if="selectedOffering" accent="info">
          {{ tenant.vmClassById(selectedOffering.vmClassId).name }}:
          {{
            tenant.vmClassById(selectedOffering.vmClassId).backupPolicies.length > 0
              ? t('dir:tier-backups', {
                  policies: tenant.vmClassById(selectedOffering.vmClassId).backupPolicies.join(', '),
                })
              : t('dir:tier-no-backups')
          }}
        </UiInfo>
      </UiCard>

      <!-- 3. Network & storage -->
      <UiCard>
        <UiCardTitle>
          <span class="step"
            ><UiCounter value="3" accent="brand" size="small" variant="primary" /> {{ t('dir:network-storage') }}</span
          >
          <template #description>{{ t('dir:network-storage-description') }}</template>
        </UiCardTitle>
        <UiRichRadioButtonGroup accent="brand">
          <UiRichRadioButton
            v-model="network"
            value="project"
            icon="fa:network-wired"
            :description="tenant.zones.find(z => z.id === tenant.currentProject.zoneId)?.name"
            accent="brand"
          >
            {{ tenant.currentProject.networkName }}
          </UiRichRadioButton>
        </UiRichRadioButtonGroup>
        <UiRadioButtonGroup :label="t('dir:additional-data-disk')" accent="brand" gap="wide">
          <UiRadioButton
            v-for="size in DISK_SIZES"
            :key="size"
            v-model="extraDisk"
            :value="String(size)"
            :disabled="size > storageLeft"
            accent="brand"
          >
            {{ size === 0 ? t('dir:none') : `+${size} GiB` }}
          </UiRadioButton>
        </UiRadioButtonGroup>
        <span class="typo-body-regular-small muted">
          {{
            t('dir:per-gib-month', {
              price: formatMoney(
                tenant.storageClassOf(tenant.currentProject).diskGiBHourRate * HOURS_PER_MONTH,
                tenant.currency,
                3
              ),
              left: Math.floor(storageLeft),
            })
          }}
        </span>
      </UiCard>

      <!-- 4. Access -->
      <UiCard>
        <UiCardTitle>
          <span class="step"
            ><UiCounter value="4" accent="brand" size="small" variant="primary" /> {{ t('dir:ssh-keys') }}</span
          >
          <template #description>{{ t('dir:ssh-keys-description') }}</template>
        </UiCardTitle>
        <div class="keys">
          <UiCheckbox
            v-for="key in tenant.currentUser.sshKeys"
            :key="key.id"
            v-model="form.sshKeyIds[key.id]"
            accent="brand"
          >
            {{ key.title }} <span class="typo-body-regular-small muted">· {{ key.type }} · {{ key.fingerprint }}</span>
          </UiCheckbox>
          <UiLink size="small" to="/keys" icon="fa:plus">{{ t('dir:add-ssh-key') }}</UiLink>
        </div>
        <div class="access-fields">
          <div class="field">
            <UiLabel accent="neutral" for="login">{{ t('dir:login') }}</UiLabel>
            <UiInput id="login" v-model="form.login" accent="neutral" />
          </div>
          <div class="field">
            <UiLabel accent="neutral" for="password" :required="selectedImage?.image.loginMethod === 'password'">{{
              t('dir:password')
            }}</UiLabel>
            <div class="password-row">
              <UiInput id="password" v-model="form.password" accent="neutral" type="password" />
              <UiButton
                accent="brand"
                size="small"
                variant="secondary"
                left-icon="fa:key"
                @click="generatePassword()"
                >{{ t('dir:generate') }}</UiButton
              >
            </div>
            <span class="typo-body-regular-small muted">{{ t('dir:password-hint') }}</span>
          </div>
        </div>
      </UiCard>

      <!-- 5. Lifetime -->
      <UiCard v-if="lifecycle.maxVmDays !== undefined">
        <UiCardTitle>
          <span class="step"
            ><UiCounter value="5" accent="brand" size="small" variant="primary" /> {{ t('dir:lifetime') }}</span
          >
          <template #description>{{
            t('dir:lifetime-description', { grace: lifecycle.graceDays, max: lifecycle.maxVmDays })
          }}</template>
        </UiCardTitle>
        <UiRadioButtonGroup accent="brand" gap="wide">
          <UiRadioButton
            v-for="days in lifetimeChoices"
            :key="days"
            v-model="lifetimeDays"
            :value="String(days)"
            accent="brand"
          >
            {{ t('dir:n-days', { n: days }) }}
          </UiRadioButton>
        </UiRadioButtonGroup>
      </UiCard>
    </div>

    <!-- Summary -->
    <div class="summary-column">
      <UiCard class="summary">
        <div class="field">
          <UiLabel accent="neutral" for="name" required>{{ t('dir:instance-name') }}</UiLabel>
          <UiInput id="name" v-model="form.name" accent="neutral" placeholder="web-03" />
          <span class="typo-body-regular-small muted">{{ t('dir:instance-name-hint') }}</span>
        </div>

        <dl v-if="selectedOffering" class="lines">
          <div class="line">
            <dt>
              {{ selectedOffering.name }} · {{ selectedOffering.vcpus }} vCPU · {{ selectedOffering.memoryGiB }} GiB
            </dt>
            <dd>
              {{
                t('dir:per-month', {
                  price: formatMoney(tenant.offeringHourRate(selectedOffering) * HOURS_PER_MONTH, tenant.currency),
                })
              }}
            </dd>
          </div>
          <div v-if="Number(extraDisk) > 0" class="line">
            <dt>+{{ extraDisk }} GiB {{ t('dir:disk').toLowerCase() }}</dt>
            <dd>{{ t('dir:per-month', { price: formatMoney(extraDiskMonthly, tenant.currency) }) }}</dd>
          </div>
          <div class="line">
            <dt>{{ t('dir:tier') }} {{ tenant.vmClassById(selectedOffering.vmClassId).name }}</dt>
            <dd class="muted">
              {{ tenant.vmClassById(selectedOffering.vmClassId).backupPolicies.length > 0 ? t('dir:backups') : '-' }}
            </dd>
          </div>
        </dl>

        <div class="estimate">
          <VtsKeyFigure
            :label="t('dir:estimated-cost')"
            :value="formatMoney(monthlyEstimate, tenant.currency)"
            unit="/month"
            accent="neutral"
            size="large"
          >
            <template #footnote>{{ formatRate(hourlyEstimate, tenant.currency) }}, billed per hour</template>
          </VtsKeyFigure>
        </div>

        <div>
          <span class="typo-h6 muted">{{ t('dir:project-quota-after') }}</span>
          <QuotaBars :quota="tenant.currentProject.quota" :usage="usageAfter" />
        </div>

        <UiButton
          :disabled="!canCreate"
          accent="brand"
          left-icon="fa:plus"
          size="medium"
          variant="primary"
          @click="create()"
        >
          {{ t('dir:create-instance') }}
        </UiButton>
      </UiCard>
    </div>
  </div>
</template>

<script lang="ts" setup>
import QuotaBars from '@/components/QuotaBars.vue'
import { formatMoney, formatRate } from '@/shared/format.ts'
import type { OfferingFamily } from '@/shared/types.ts'
import { NOW } from '@/stores/fixtures.ts'
import { useTenantStore } from '@/stores/tenant.store.ts'
import VtsKeyFigure from '@core/components/key-figure/VtsKeyFigure.vue'
import VtsHeaderCell from '@core/components/table/cells/VtsHeaderCell.vue'
import VtsNumberCell from '@core/components/table/cells/VtsNumberCell.vue'
import VtsTagCell from '@core/components/table/cells/VtsTagCell.vue'
import VtsRow from '@core/components/table/VtsRow.vue'
import VtsTable from '@core/components/table/VtsTable.vue'
import UiButton from '@core/components/ui/button/UiButton.vue'
import UiCard from '@core/components/ui/card/UiCard.vue'
import UiCardTitle from '@core/components/ui/card-title/UiCardTitle.vue'
import UiCheckbox from '@core/components/ui/checkbox/UiCheckbox.vue'
import UiCounter from '@core/components/ui/counter/UiCounter.vue'
import UiInfo from '@core/components/ui/info/UiInfo.vue'
import UiInput from '@core/components/ui/input/UiInput.vue'
import UiLabel from '@core/components/ui/label/UiLabel.vue'
import UiLink from '@core/components/ui/link/UiLink.vue'
import UiRadioButton from '@core/components/ui/radio-button/UiRadioButton.vue'
import UiRadioButtonGroup from '@core/components/ui/radio-button-group/UiRadioButtonGroup.vue'
import UiRichRadioButton from '@core/components/ui/rich-radio-button/UiRichRadioButton.vue'
import UiRichRadioButtonGroup from '@core/components/ui/rich-radio-button-group/UiRichRadioButtonGroup.vue'
import UiTableCell from '@core/components/ui/table-cell/UiTableCell.vue'
import UiTag from '@core/components/ui/tag/UiTag.vue'
import UiTitle from '@core/components/ui/title/UiTitle.vue'
import { computed, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'

const { t } = useI18n()
const router = useRouter()
const tenant = useTenantStore()

const HOURS_PER_MONTH = 730
const FAMILIES: OfferingFamily[] = ['general', 'cpu', 'memory']
const DISK_SIZES = [0, 20, 50, 100, 250]

const form = reactive({
  name: '',
  imageId: tenant.projectImages[0]?.image.id ?? '',
  imageVersionId: tenant.projectImages[0]?.versions[0]?.id ?? '',
  offeringId: tenant.projectOfferings[0]?.id ?? '',
  login: tenant.projectImages[0]?.image.defaultUser ?? '',
  password: '',
  sshKeyIds: Object.fromEntries(tenant.currentUser.sshKeys.map(k => [k.id, true])) as Record<string, boolean>,
})

const selectedFamily = ref<OfferingFamily>('general')
const network = ref('project')
const extraDisk = ref('0')
const lifecycle = computed(() => tenant.currentProject.lifecycle)
const lifetimeDays = ref(String(lifecycle.value.defaultVmDays ?? lifecycle.value.maxVmDays ?? 0))

const selectedImage = computed(() => tenant.projectImages.find(entry => entry.image.id === form.imageId))
const selectedOffering = computed(() => tenant.projectOfferings.find(o => o.id === form.offeringId))
const familyOfferings = computed(() => tenant.projectOfferings.filter(o => o.family === selectedFamily.value))

// Changing the image resets the version to the current one and the login to the image default
watch(selectedImage, entry => {
  if (entry !== undefined) {
    form.imageVersionId = entry.versions[0].id
    form.login = entry.image.defaultUser
  }
})
watch(familyOfferings, list => {
  if (!list.some(o => o.id === form.offeringId) && list[0] !== undefined) {
    form.offeringId = list[0].id
  }
})

const lifetimeChoices = computed(() => [7, 14, 30, 60, 90].filter(d => d <= (lifecycle.value.maxVmDays ?? 0)))

const storageLeft = computed(
  () =>
    (tenant.currentProject.quota.storageGiB ?? Infinity) -
    tenant.quotaUsage.storageGiB -
    (selectedOffering.value?.diskGiB ?? 0)
)

const extraDiskMonthly = computed(
  () => Number(extraDisk.value) * tenant.storageClassOf(tenant.currentProject).diskGiBHourRate * HOURS_PER_MONTH
)

const hourlyEstimate = computed(() =>
  selectedOffering.value === undefined
    ? 0
    : tenant.offeringHourRate(selectedOffering.value) + extraDiskMonthly.value / HOURS_PER_MONTH
)
const monthlyEstimate = computed(() => hourlyEstimate.value * HOURS_PER_MONTH)

const usageAfter = computed(() => {
  const usage = { ...tenant.quotaUsage }
  if (selectedOffering.value !== undefined) {
    usage.instances += 1
    usage.vcpus += selectedOffering.value.vcpus
    usage.memoryGiB += selectedOffering.value.memoryGiB
    usage.storageGiB += selectedOffering.value.diskGiB + Number(extraDisk.value)
  }
  return usage
})

const exceedsQuota = computed(() => {
  const { quota } = tenant.currentProject
  const u = usageAfter.value
  return (
    (quota.instances !== undefined && u.instances > quota.instances) ||
    (quota.vcpus !== undefined && u.vcpus > quota.vcpus) ||
    (quota.memoryGiB !== undefined && u.memoryGiB > quota.memoryGiB) ||
    (quota.storageGiB !== undefined && u.storageGiB > quota.storageGiB)
  )
})

const canCreate = computed(
  () =>
    tenant.can.operate &&
    form.name.trim() !== '' &&
    selectedOffering.value !== undefined &&
    !exceedsQuota.value &&
    (selectedImage.value?.image.loginMethod !== 'password' || form.password !== '')
)

function generatePassword() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789'
  form.password = Array.from(crypto.getRandomValues(new Uint8Array(16)), b => alphabet[b % alphabet.length]).join('')
}

function create() {
  const days = Number(lifetimeDays.value)
  tenant.createInstance({
    name: form.name.trim(),
    imageId: form.imageId,
    imageVersionId: form.imageVersionId,
    offeringId: form.offeringId,
    extraDiskGiB: Number(extraDisk.value),
    expiresAt:
      lifecycle.value.maxVmDays !== undefined && days > 0
        ? new Date(NOW.getTime() + days * 86_400_000).toISOString()
        : undefined,
  })
  router.push('/instances')
}
</script>

<style lang="postcss" scoped>
.subtitle {
  margin: -1.6rem 0 0;
  color: var(--color-neutral-txt-secondary);
}

.columns {
  display: grid;
  grid-template-columns: minmax(0, 2fr) minmax(32rem, 1fr);
  gap: 1.6rem;
  align-items: start;

  @media (--small-or-medium) {
    grid-template-columns: minmax(0, 1fr);
  }
}

.form-column,
.summary-column {
  display: flex;
  flex-direction: column;
  gap: 1.6rem;
}

.summary-column {
  position: sticky;
  top: 0;
}

.step {
  display: inline-flex;
  align-items: center;
  gap: 0.8rem;
}

.card-header {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 1.6rem;
}

.families {
  display: flex;
  gap: 0.4rem;
}

.offering-row {
  cursor: pointer;
}

.keys,
.access-fields,
.field,
.summary,
.lines,
.estimate {
  display: flex;
  flex-direction: column;
  gap: 0.8rem;
}

.summary {
  gap: 2.4rem;
}

.access-fields {
  gap: 1.6rem;
}

.password-row {
  display: flex;
  gap: 0.8rem;
  align-items: center;
}

.lines {
  margin: 0;

  .line {
    display: flex;
    justify-content: space-between;
    gap: 1.6rem;

    dt,
    dd {
      margin: 0;
    }
  }
}

.estimate {
  gap: 0.2rem;
  padding: 1.6rem 0;
  border-block: 0.1rem solid var(--color-neutral-border);
}

.muted {
  color: var(--color-neutral-txt-secondary);
}
</style>
