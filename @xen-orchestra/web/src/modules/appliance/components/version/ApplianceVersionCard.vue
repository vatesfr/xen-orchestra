<template>
  <UiCard class="appliance-version-card">
    <UiCardTitle>
      {{ t('version') }}
      <template v-if="upgrade !== undefined || !checking" #info>
        <UiTag v-if="upgrade !== undefined" accent="info" variant="secondary">
          {{ t('appliance:installing') }}
        </UiTag>
        <UiTag v-else-if="!registered" accent="warning" icon="fa:lock" variant="secondary">
          {{ t('appliance:updates-blocked') }}
        </UiTag>
        <UiTag v-else-if="!hasUpdates" accent="success" icon="fa:check" variant="secondary">
          {{ t('up-to-date') }}
        </UiTag>
        <UiTag v-else accent="info" icon="action:download" variant="secondary">
          {{ t('appliance:update-available') }}
        </UiTag>
      </template>
      <template #description>
        <template v-if="checking">{{ t('appliance:channel-checking', { channel }) }}</template>
        <template v-else-if="lastCheckedDate !== undefined">
          <I18nT keypath="appliance:channel-last-check" scope="global" tag="span">
            <template #channel>{{ channel }}</template>
            <template #date>
              <code>{{ lastCheckedDate }}</code>
            </template>
          </I18nT>
        </template>
        <template v-else>{{ t('appliance:channel', { channel }) }}</template>
      </template>
    </UiCardTitle>

    <template v-if="upgrade !== undefined">
      <ApplianceUpgradeProgress :upgrade />
      <VtsDivider type="stretch" />
      <div class="install">
        <ApplianceUpgradeButton :channel :current-version :next-version busy />
        <span class="warning typo-body-regular-small">{{ t('appliance:install-also-in-tasks') }}</span>
      </div>
    </template>

    <div v-else-if="registered && !hasUpdates" class="latest" :class="{ mobile: uiStore.isSmall }">
      <VtsStateHero v-if="checking" class="illustration" format="card" size="large" type="busy" />
      <VtsStateHeroIllustration v-else class="illustration" type="all-done" />
      <span v-if="checking" class="typo-h3" role="status">{{ t('appliance:checking-for-updates') }}</span>
      <div v-else class="latest-content">
        <div class="latest-title">
          <span class="typo-h3">{{ t('appliance:on-latest-version') }}</span>
          <span class="description typo-body-regular">{{ t('appliance:nothing-to-do') }}</span>
        </div>
        <VtsCardRowKeyValue v-if="currentVersion !== undefined">
          <template #key>{{ t('version') }}</template>
          <template #value>{{ currentVersion }}</template>
        </VtsCardRowKeyValue>
        <VtsCardRowKeyValue v-if="upgradeSnapshots !== undefined">
          <template #key>{{ t('appliance:way-back') }}</template>
          <template #value>
            <I18nT
              v-if="lastUpgradeSnapshot !== undefined"
              keypath="appliance:upgrade-snapshots-way-back"
              :plural="upgradeSnapshots.length"
              scope="global"
              tag="span"
            >
              <template #snapshot>
                <UiLink
                  :to="{ name: '/vm/[id]/snapshots', params: { id: lastUpgradeSnapshot.$snapshot_of } }"
                  size="small"
                >
                  {{ lastUpgradeSnapshotDate }}
                </UiLink>
              </template>
              <template #count>{{ upgradeSnapshots.length }}</template>
            </I18nT>
            <template v-else>{{ t('no-snapshot-detected') }}</template>
          </template>
        </VtsCardRowKeyValue>
        <UiLink v-if="currentVersion !== undefined" :href="XO_LINKS.CHANGELOG" size="small">
          {{ t('appliance:whats-new-in', { version: currentVersion }) }}
        </UiLink>
      </div>
    </div>

    <template v-else>
      <div class="versions">
        <ApplianceVersionBlock :label="t('appliance:you-run')" :version="installedVersionLabel" variant="neutral" />
        <VtsIcon class="arrow" name="fa:arrow-right" size="medium" />
        <ApplianceVersionBlock
          v-if="nextVersion === undefined"
          :detail="unknownNextVersionDetail"
          :label="t('appliance:next-version')"
          :version="t('unknown')"
          variant="unknown"
        />
        <ApplianceVersionBlock
          v-else
          :detail="t('appliance:channel', { channel })"
          :label="t('appliance:next-version')"
          :version="nextVersion"
          variant="highlighted"
        />
      </div>

      <UiInfo v-if="registered === false" accent="warning">
        {{ t('appliance:updates-blocked-until-registered') }}
      </UiInfo>

      <template v-else>
        <div class="whats-new">
          <span class="typo-body-bold">{{ t('appliance:whats-new') }}</span>
          <div class="links">
            <UiLink :href="XO_LINKS.BLOG" size="small">
              {{ t('appliance:blog-post') }}
            </UiLink>
            <UiLink :href="XO_LINKS.CHANGELOG" size="small">
              {{ t('appliance:changelog') }}
            </UiLink>
          </div>
        </div>

        <VtsDivider type="stretch" />

        <div class="install">
          <ApplianceUpgradeButton :channel :current-version :next-version @upgraded="emit('upgraded')" />
          <span class="warning typo-body-regular-small">{{ t('appliance:restart-interrupts-warning') }}</span>
        </div>
      </template>
    </template>
  </UiCard>
</template>

<script lang="ts" setup>
import ApplianceUpgradeButton from '@/modules/appliance/components/actions/upgrade/ApplianceUpgradeButton.vue'
import ApplianceUpgradeProgress from '@/modules/appliance/components/version/ApplianceUpgradeProgress.vue'
import ApplianceVersionBlock from '@/modules/appliance/components/version/ApplianceVersionBlock.vue'
import type { ApplianceUpgrade } from '@/modules/appliance/types/appliance-upgrade.type.ts'
import type { FrontXoVmSnapshot } from '@/modules/snapshot/components/remote-resources/use-xo-vm-snapshot-collection.ts'
import { getLatestVmSnapshot } from '@/modules/snapshot/utils/xo-vm-snapshot.util.ts'
import { XO_LINKS } from '@/shared/constants.ts'
import VtsCardRowKeyValue from '@core/components/card/VtsCardRowKeyValue.vue'
import VtsDivider from '@core/components/divider/VtsDivider.vue'
import VtsIcon from '@core/components/icon/VtsIcon.vue'
import VtsStateHero from '@core/components/state-hero/VtsStateHero.vue'
import VtsStateHeroIllustration from '@core/components/state-hero/VtsStateHeroIllustration.vue'
import UiCard from '@core/components/ui/card/UiCard.vue'
import UiCardTitle from '@core/components/ui/card-title/UiCardTitle.vue'
import UiInfo from '@core/components/ui/info/UiInfo.vue'
import UiLink from '@core/components/ui/link/UiLink.vue'
import UiTag from '@core/components/ui/tag/UiTag.vue'
import { useUiStore } from '@core/stores/ui.store.ts'
import { formatDate, formatDateTime, formatTime } from '@core/utils/time.util.ts'
import { computed } from 'vue'
import { I18nT, useI18n } from 'vue-i18n'

const { currentVersion, registered, upgradeSnapshots, lastCheckedAt } = defineProps<{
  channel: string
  checking: boolean
  lastCheckedAt?: number
  hasUpdates: boolean
  registered?: boolean
  currentVersion?: string
  nextVersion?: string
  upgrade?: ApplianceUpgrade
  upgradeSnapshots?: FrontXoVmSnapshot[]
}>()

const emit = defineEmits<{
  upgraded: []
}>()

const { t } = useI18n()

const uiStore = useUiStore()

const installedVersionLabel = computed(() => {
  if (currentVersion === undefined) {
    return '-'
  }

  return currentVersion
})

const lastCheckedDate = computed(() => {
  if (lastCheckedAt === undefined) {
    return undefined
  }

  return `${formatDate(lastCheckedAt)} ${formatTime(lastCheckedAt)}`
})

const lastUpgradeSnapshot = computed(() => {
  if (upgradeSnapshots === undefined) {
    return undefined
  }

  return getLatestVmSnapshot(upgradeSnapshots)
})

const lastUpgradeSnapshotDate = computed(() => {
  if (lastUpgradeSnapshot.value === undefined) {
    return undefined
  }

  return formatDateTime(lastUpgradeSnapshot.value.snapshot_time * 1000)
})

const unknownNextVersionDetail = computed(() => {
  if (registered === false) {
    return t('appliance:register-to-check-updates')
  }

  return undefined
})
</script>

<style lang="postcss" scoped>
.appliance-version-card {
  .versions {
    display: flex;
    align-items: stretch;
    gap: 1.6rem;

    .arrow {
      align-self: center;
      color: var(--color-brand-txt-base);
    }
  }

  .latest {
    display: flex;
    align-items: center;
    gap: 2.4rem;

    &.mobile {
      flex-direction: column;
    }

    .illustration {
      flex: none;
      width: 18rem;
      height: 18rem;
    }

    .latest-content {
      display: flex;
      flex-direction: column;
      gap: 1.6rem;
      min-width: 0;
    }

    .latest-title {
      display: flex;
      flex-direction: column;
      gap: 0.4rem;
    }

    .description {
      color: var(--color-neutral-txt-secondary);
    }
  }

  .whats-new {
    display: flex;
    flex-direction: column;
    gap: 0.8rem;

    .links {
      display: flex;
      gap: 2.4rem;
    }
  }

  .install {
    display: flex;
    align-items: center;
    gap: 1.6rem;

    .warning {
      color: var(--color-neutral-txt-secondary);
    }
  }
}
</style>
