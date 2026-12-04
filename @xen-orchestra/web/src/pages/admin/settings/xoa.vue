<template>
  <ApplianceHeader />
  <div class="scroll-container">
    <div class="appliance" :class="{ mobile: uiStore.isSmall }">
      <UiAlert v-if="!isRegistered" accent="warning" class="full-width">
        <span class="typo-body-bold">{{ t('appliance:appliance-not-registered') }}</span>
        <template #description>{{ t('appliance:appliance-not-registered-description') }}</template>
      </UiAlert>
      <div class="column main">
        <ApplianceVersionCard
          :channel="channelLabel"
          :checking="isCheckingUpdates"
          :last-checked-at="lastCheckedAt"
          :has-updates="hasUpdates"
          :current-version
          :next-version
          :registered="isRegistered"
          :upgrade
          :upgrade-snapshots
        />
        <ApplianceHealthCheckCard />
      </div>
      <div class="column">
        <ApplianceUpdateSettingsCard :channel="channelLabel" />
        <ApplianceConnectionCard :proxy />
        <ApplianceRegistrationCard :registered="isRegistered" />
      </div>
      <AppliancePackagesCard :packages :busy="isCheckingUpdates" :error="hasCheckUpdatesError" class="full-width" />
    </div>
  </div>
</template>

<script lang="ts" setup>
import ApplianceHeader from '@/modules/admin/components/ApplianceHeader.vue'
import ApplianceConnectionCard from '@/modules/appliance/components/connection/ApplianceConnectionCard.vue'
import ApplianceHealthCheckCard from '@/modules/appliance/components/health-check/ApplianceHealthCheckCard.vue'
import AppliancePackagesCard from '@/modules/appliance/components/packages/AppliancePackagesCard.vue'
import ApplianceRegistrationCard from '@/modules/appliance/components/registration/ApplianceRegistrationCard.vue'
import ApplianceUpdateSettingsCard from '@/modules/appliance/components/settings/ApplianceUpdateSettingsCard.vue'
import ApplianceVersionCard from '@/modules/appliance/components/version/ApplianceVersionCard.vue'
import { useXoaUpdateChannelLabel } from '@/modules/appliance/composables/use-xoa-update-channel-label.composable.ts'
import { useXoaUpgradeSnapshots } from '@/modules/appliance/composables/use-xoa-upgrade-snapshots.composable.ts'
import { useXoaUpgrade } from '@/modules/appliance/composables/use-xoa-upgrade.composable.ts'
import { useXoaPackages } from '@/modules/appliance/remote-resources/use-xoa-packages.ts'
import { useXoaProxy } from '@/modules/appliance/remote-resources/use-xoa-proxy.ts'
import UiAlert from '@core/components/ui/alert/UiAlert.vue'
import { useUiStore } from '@core/stores/ui.store.ts'
import { onMounted } from 'vue'
import { useI18n } from 'vue-i18n'

const uiStore = useUiStore()

const { t } = useI18n()

const { channelLabel } = useXoaUpdateChannelLabel()

const {
  packages,
  hasUpdates,
  currentVersion,
  nextVersion,
  isRegistered,
  lastCheckedAt,
  isCheckingUpdates,
  hasCheckUpdatesError,
  checkUpdates,
} = useXoaPackages()

// App.vue keeps the packages subscribed (periodic check), so opening this page alone would not refetch them
onMounted(() => {
  if (isCheckingUpdates.value) {
    return
  }

  void checkUpdates()
})

const { upgrade } = useXoaUpgrade()

const { upgradeSnapshots } = useXoaUpgradeSnapshots()

const { proxy } = useXoaProxy()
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
