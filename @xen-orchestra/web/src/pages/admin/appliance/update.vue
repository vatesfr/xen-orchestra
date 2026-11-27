<template>
  <div class="scroll-container">
    <div class="appliance" :class="{ mobile: uiStore.isSmall }">
      <UiAlert v-if="!registered" accent="warning" class="full-width">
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
          :registered
          :upgrade
          :upgrade-snapshots
          @upgraded="handleUpgraded()"
        />
        <ApplianceHealthCheckCard />
      </div>
      <div class="column">
        <ApplianceUpdateSettingsCard :channel="channelLabel" />
        <ApplianceConnectionCard :proxy />
        <ApplianceRegistrationCard :registered />
      </div>
      <AppliancePackagesCard :packages class="full-width" />
    </div>
  </div>
</template>

<script lang="ts" setup>
import ApplianceConnectionCard from '@/modules/appliance/components/connection/ApplianceConnectionCard.vue'
import ApplianceHealthCheckCard from '@/modules/appliance/components/health-check/ApplianceHealthCheckCard.vue'
import AppliancePackagesCard from '@/modules/appliance/components/packages/AppliancePackagesCard.vue'
import ApplianceRegistrationCard from '@/modules/appliance/components/registration/ApplianceRegistrationCard.vue'
import ApplianceUpdateSettingsCard from '@/modules/appliance/components/settings/ApplianceUpdateSettingsCard.vue'
import ApplianceVersionCard from '@/modules/appliance/components/version/ApplianceVersionCard.vue'
import { useXoaUpgrade } from '@/modules/appliance/composables/use-xoa-upgrade.composable.ts'
import { useXoaAppliance } from '@/modules/appliance/remote-resources/use-xoa-appliance.ts'
import { useXoaPackages } from '@/modules/appliance/remote-resources/use-xoa-packages.ts'
import { useXoaProxy } from '@/modules/appliance/remote-resources/use-xoa-proxy.ts'
import { useXoaUpdateChannel } from '@/modules/appliance/remote-resources/use-xoa-update-channel.ts'
import { useXoVmSnapshotCollection } from '@/modules/snapshot/components/remote-resources/use-xo-vm-snapshot-collection.ts'
import UiAlert from '@core/components/ui/alert/UiAlert.vue'
import { useUiStore } from '@core/stores/ui.store.ts'
import { computed, onMounted } from 'vue'
import { useI18n } from 'vue-i18n'

// name given by `snapshotBeforeUpgrade` in xo-server, the only snapshots its rotation applies to
const UPGRADE_SNAPSHOT_NAME = 'Snapshot before update, delete after successful upgrade.'

const uiStore = useUiStore()

const { t } = useI18n()

const { channel } = useXoaUpdateChannel()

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

// App.vue keeps the packages subscribed (periodic check), so opening this page alone would not refetch them
onMounted(() => {
  if (isCheckingUpdates.value) {
    return
  }

  void checkUpdates()
})

const { upgrade } = useXoaUpgrade()

const { xoaVmId } = useXoaAppliance()

const { snapshots, areSnapshotsReady } = useXoVmSnapshotCollection()

// `undefined` hides the way back row: the XOA VM is unknown, or its snapshots are not loaded yet
const upgradeSnapshots = computed(() => {
  if (xoaVmId.value === undefined || !areSnapshotsReady.value) {
    return undefined
  }

  return snapshots.value.filter(
    snapshot => snapshot.$snapshot_of === xoaVmId.value && snapshot.name_label === UPGRADE_SNAPSHOT_NAME
  )
})

function handleUpgraded() {
  checkUpdates()
}

// TEMP: until there is a registration route, a 409 from the check means "not registered"
const registered = computed(() => !hasCheckUpdatesError.value)

const { proxy } = useXoaProxy()

const channelLabel = computed(() => {
  if (channel.value === undefined) {
    return t('unknown')
  }

  return channel.value
})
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
