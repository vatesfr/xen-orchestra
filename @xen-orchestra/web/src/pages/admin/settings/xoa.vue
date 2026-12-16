<template>
  <ApplianceHeader />
  <div class="scroll-container">
    <div class="appliance" :class="{ mobile: uiStore.isSmall }">
      <UiAlert v-if="isKnownUnregistered && upgrade === undefined" accent="warning" class="full-width">
        <span class="typo-body-bold">{{ t('appliance:appliance-not-registered') }}</span>
        <template #description>{{ t('appliance:appliance-not-registered-description') }}</template>
      </UiAlert>
      <div class="column main">
        <ApplianceVersionCard
          :channel="channelLabel"
          :changelog-url
          :checking="isCheckingUpdates"
          :check-failed="hasCheckUpdatesError"
          :last-checked-at="lastCheckedAt"
          :has-updates="hasUpdates"
          :packages
          :current-version
          :next-version
          :registered="!isKnownUnregistered"
          :upgrade
          :upgrade-snapshots
        />
        <ApplianceHealthCheckCard />
      </div>
      <div class="column">
        <ApplianceUpdateSettingsCard :channel="channelLabel" />
        <ApplianceConnectionCard :proxy :ready="isProxyReady" :has-error="hasProxyError" />
        <ApplianceRegistrationCard :account="registrationEmail" :registered="isRegistered" />
      </div>
    </div>
  </div>
</template>

<script lang="ts" setup>
import ApplianceHeader from '@/modules/admin/components/ApplianceHeader.vue'
import ApplianceConnectionCard from '@/modules/appliance/components/connection/ApplianceConnectionCard.vue'
import ApplianceHealthCheckCard from '@/modules/appliance/components/health-check/ApplianceHealthCheckCard.vue'
import ApplianceRegistrationCard from '@/modules/appliance/components/registration/ApplianceRegistrationCard.vue'
import ApplianceUpdateSettingsCard from '@/modules/appliance/components/settings/ApplianceUpdateSettingsCard.vue'
import ApplianceVersionCard from '@/modules/appliance/components/version/ApplianceVersionCard.vue'
import { useXoaChangelogUrl } from '@/modules/appliance/composables/use-xoa-changelog-url.composable.ts'
import { useXoaUpdateChannelLabel } from '@/modules/appliance/composables/use-xoa-update-channel-label.composable.ts'
import { useXoaUpgradeSnapshots } from '@/modules/appliance/composables/use-xoa-upgrade-snapshots.composable.ts'
import { useXoaUpgrade } from '@/modules/appliance/composables/use-xoa-upgrade.composable.ts'
import { useXoaPackages } from '@/modules/appliance/remote-resources/use-xoa-packages.ts'
import { useXoaProxy } from '@/modules/appliance/remote-resources/use-xoa-proxy.ts'
import { useXoaRegistration } from '@/modules/appliance/remote-resources/use-xoa-registration.ts'
import UiAlert from '@core/components/ui/alert/UiAlert.vue'
import { useUiStore } from '@core/stores/ui.store.ts'
import { computed, onMounted, watch } from 'vue'
import { useI18n } from 'vue-i18n'

const uiStore = useUiStore()

const { t } = useI18n()

const { channelLabel } = useXoaUpdateChannelLabel()

const { changelogUrl } = useXoaChangelogUrl()

const {
  packages,
  hasUpdates,
  currentVersion,
  nextVersion,
  lastCheckedAt,
  isCheckingUpdates,
  hasCheckUpdatesError,
  checkUpdates,
} = useXoaPackages()

const { isRegistered, registrationEmail, reloadRegistration } = useXoaRegistration()

const isKnownUnregistered = computed(() => isRegistered.value === false)

watch(isCheckingUpdates, (isChecking, wasChecking) => {
  if (isChecking || !wasChecking) {
    return
  }

  void reloadRegistration()
})

onMounted(() => {
  if (isCheckingUpdates.value) {
    return
  }

  void checkUpdates()
})

const { upgrade } = useXoaUpgrade()

const { upgradeSnapshots } = useXoaUpgradeSnapshots()

const { proxy, isProxyReady, hasProxyError } = useXoaProxy()
</script>

<style lang="postcss" scoped>
.scroll-container {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
}

.appliance {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  align-items: start;
  gap: 0.8rem;
  margin: 0.8rem;

  .column {
    display: flex;
    flex-direction: column;
    gap: 0.8rem;
    min-width: 0;
  }

  .main {
    grid-column: span 2;
  }

  .full-width {
    grid-column: 1 / -1;
  }

  &.mobile {
    display: flex;
    flex-direction: column;
  }
}
</style>
