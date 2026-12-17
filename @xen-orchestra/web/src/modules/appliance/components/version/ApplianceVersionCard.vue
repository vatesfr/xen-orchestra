<template>
  <UiCard class="appliance-version-card">
    <UiCardTitle>
      {{ t('version') }}
      <template v-if="statusTag !== undefined" #info>
        <UiTag :accent="statusTag.accent" :icon="statusTag.icon" variant="secondary">
          {{ statusTag.label }}
        </UiTag>
      </template>
      <template #description>
        <VtsInlineParts separator="bullet">
          <span>{{ t('appliance:channel', { channel }) }}</span>
          <span v-if="checking">{{ t('appliance:checking-now') }}</span>
          <I18nT v-else-if="lastCheckedDate !== undefined" keypath="appliance:last-check" scope="global" tag="span">
            <template #date>
              <code>{{ lastCheckedDate }}</code>
            </template>
          </I18nT>
        </VtsInlineParts>
      </template>
    </UiCardTitle>

    <ApplianceUpgradeProgress v-if="upgrade !== undefined" :upgrade />

    <ApplianceVersionUpToDate
      v-else-if="isUpToDateLayoutShown"
      :changelog-url
      :checking
      :current-version
      :upgrade-snapshots
    />

    <template v-else>
      <div class="versions">
        <ApplianceVersionBlock
          :label="t('appliance:you-run')"
          :version="currentVersion ?? t('unknown')"
          variant="neutral"
        />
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

      <UiInfo v-if="!registered" accent="warning">
        {{ t('appliance:updates-blocked-until-registered') }}
      </UiInfo>

      <UiAlert v-else-if="checkFailed" accent="danger">
        <span class="typo-body-bold">{{ t('appliance:check-failed') }}</span>
        <template #description>
          <div class="check-failed">
            {{ t('appliance:check-failed-description') }}
            <UiButton accent="brand" size="small" variant="secondary" @click="checkUpdates()">
              {{ t('action:check-again') }}
            </UiButton>
          </div>
        </template>
      </UiAlert>

      <div v-else class="whats-new">
        <span class="typo-body-bold">{{ t('appliance:whats-new') }}</span>
        <div class="links">
          <UiLink :href="XO_LINKS.BLOG" size="small">
            {{ t('appliance:blog-post') }}
          </UiLink>
          <UiLink :href="changelogUrl" size="small">
            {{ t('appliance:changelog') }}
          </UiLink>
        </div>
      </div>
    </template>

    <AppliancePackagesAccordion v-if="isPackageListShown" :packages />

    <div v-if="isInstallSectionShown" class="install">
      <ApplianceUpgradeButton />
      <span class="warning typo-body-regular-small">{{ installWarning }}</span>
    </div>
  </UiCard>
</template>

<script lang="ts" setup>
import ApplianceUpgradeButton from '@/modules/appliance/components/actions/upgrade/ApplianceUpgradeButton.vue'
import AppliancePackagesAccordion from '@/modules/appliance/components/packages/AppliancePackagesAccordion.vue'
import ApplianceUpgradeProgress from '@/modules/appliance/components/version/ApplianceUpgradeProgress.vue'
import ApplianceVersionBlock from '@/modules/appliance/components/version/ApplianceVersionBlock.vue'
import ApplianceVersionUpToDate from '@/modules/appliance/components/version/ApplianceVersionUpToDate.vue'
import { useXoaPackages } from '@/modules/appliance/remote-resources/use-xoa-packages.ts'
import type { AppliancePackage } from '@/modules/appliance/types/appliance-package.type.ts'
import type { ApplianceUpgrade } from '@/modules/appliance/types/appliance-upgrade.type.ts'
import type { FrontXoVmSnapshot } from '@/modules/snapshot/components/remote-resources/use-xo-vm-snapshot-collection.ts'
import { XO_LINKS } from '@/shared/constants.ts'
import type { IconName } from '@core/icons'
import VtsIcon from '@core/components/icon/VtsIcon.vue'
import VtsInlineParts from '@core/components/inline-parts/VtsInlineParts.vue'
import UiAlert from '@core/components/ui/alert/UiAlert.vue'
import UiButton from '@core/components/ui/button/UiButton.vue'
import UiCard from '@core/components/ui/card/UiCard.vue'
import UiCardTitle from '@core/components/ui/card-title/UiCardTitle.vue'
import UiInfo from '@core/components/ui/info/UiInfo.vue'
import UiLink from '@core/components/ui/link/UiLink.vue'
import UiTag, { type TagAccent } from '@core/components/ui/tag/UiTag.vue'
import { formatDateTime } from '@core/utils/time.util.ts'
import { computed } from 'vue'
import { I18nT, useI18n } from 'vue-i18n'

const { checking, checkFailed, hasUpdates, packages, registered, upgrade, lastCheckedAt } = defineProps<{
  channel: string
  changelogUrl: string
  checking: boolean
  checkFailed: boolean
  lastCheckedAt?: number
  hasUpdates: boolean
  packages: AppliancePackage[]
  registered: boolean
  currentVersion?: string
  nextVersion?: string
  upgrade?: ApplianceUpgrade
  upgradeSnapshots?: FrontXoVmSnapshot[]
}>()

const { t } = useI18n()

const { checkUpdates } = useXoaPackages()

const statusTag = computed<{ label: string; accent: TagAccent; icon?: IconName } | undefined>(() => {
  if (upgrade !== undefined) {
    return { label: t('appliance:installing'), accent: 'info' }
  }

  if (checking) {
    return undefined
  }

  if (!registered) {
    return { label: t('appliance:updates-blocked'), accent: 'warning', icon: 'fa:lock' }
  }

  if (checkFailed) {
    return undefined
  }

  if (!hasUpdates) {
    return { label: t('up-to-date'), accent: 'success', icon: 'fa:check' }
  }

  return { label: t('appliance:update-available'), accent: 'info', icon: 'action:download' }
})

const lastCheckedDate = computed(() => {
  if (lastCheckedAt === undefined) {
    return undefined
  }

  return formatDateTime(lastCheckedAt)
})

const unknownNextVersionDetail = computed(() => {
  if (!registered) {
    return t('appliance:register-to-check-updates')
  }

  return undefined
})

const isUpToDateLayoutShown = computed(() => {
  if (checking) {
    return true
  }

  return registered && !checkFailed && !hasUpdates
})

const isInstallSectionShown = computed(() => {
  if (upgrade !== undefined) {
    return true
  }

  if (checking) {
    return false
  }

  return registered && hasUpdates
})

const isPackageListShown = computed(() => {
  if (upgrade !== undefined || checking) {
    return false
  }

  return packages.length > 0
})

const installWarning = computed(() => {
  if (upgrade !== undefined) {
    return t('appliance:install-also-in-tasks')
  }

  return t('appliance:restart-interrupts-warning')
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

  .whats-new {
    display: flex;
    flex-direction: column;
    gap: 0.8rem;

    .links {
      display: flex;
      gap: 2.4rem;
    }
  }

  .check-failed {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 0.8rem;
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
