<template>
  <ApplianceHeader />
  <div class="scroll-container">
    <div class="appliance" :class="{ mobile: uiStore.isSmall }">
      <UiAlert v-if="!isRegistered" accent="warning" class="full-width">
        <span class="typo-body-bold">{{ t('appliance:appliance-not-registered') }}</span>
        <template #description>{{ t('appliance:appliance-not-registered-description') }}</template>
      </UiAlert>
      <ApplianceVersionCard
        class="main"
        :channel="channelLabel"
        :checking="isCheckingUpdates"
        :has-updates="hasUpdates"
        :current-version
        :next-version
        :registered="isRegistered"
        :upgrade
        :upgrade-snapshots
      />
      <AppliancePackagesCard :packages :busy="isCheckingUpdates" :error="hasCheckUpdatesError" class="full-width" />
    </div>
  </div>
</template>

<script lang="ts" setup>
import ApplianceHeader from '@/modules/admin/components/ApplianceHeader.vue'
import AppliancePackagesCard from '@/modules/appliance/components/packages/AppliancePackagesCard.vue'
import ApplianceVersionCard from '@/modules/appliance/components/version/ApplianceVersionCard.vue'
import { useXoaUpdateChannelLabel } from '@/modules/appliance/composables/use-xoa-update-channel-label.composable.ts'
import { useXoaUpgradeSnapshots } from '@/modules/appliance/composables/use-xoa-upgrade-snapshots.composable.ts'
import { useXoaUpgrade } from '@/modules/appliance/composables/use-xoa-upgrade.composable.ts'
import { useXoaPackages } from '@/modules/appliance/remote-resources/use-xoa-packages.ts'
import UiAlert from '@core/components/ui/alert/UiAlert.vue'
import { useUiStore } from '@core/stores/ui.store.ts'
import { useI18n } from 'vue-i18n'

const uiStore = useUiStore()

const { t } = useI18n()

const { channelLabel } = useXoaUpdateChannelLabel()

const { packages, hasUpdates, currentVersion, nextVersion, isRegistered, isCheckingUpdates, hasCheckUpdatesError } =
  useXoaPackages()

const { upgrade } = useXoaUpgrade()

const { upgradeSnapshots } = useXoaUpgradeSnapshots()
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

  .main {
    grid-column: span 2;
    min-width: 0;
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
