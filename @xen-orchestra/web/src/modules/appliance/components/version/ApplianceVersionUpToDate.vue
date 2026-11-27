<template>
  <div class="appliance-version-up-to-date" :class="{ mobile: uiStore.isSmall }">
    <VtsStateHero v-if="checking" class="illustration" format="card" size="large" type="busy" />
    <VtsStateHeroIllustration v-else class="illustration" type="all-done" />
    <span v-if="checking" class="typo-h3" role="status">{{ t('appliance:checking-for-updates') }}</span>
    <div v-else class="content">
      <div class="title">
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
            keypath="appliance:n-upgrade-snapshots-way-back"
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
</template>

<script lang="ts" setup>
import type { FrontXoVmSnapshot } from '@/modules/snapshot/components/remote-resources/use-xo-vm-snapshot-collection.ts'
import { getLatestVmSnapshot } from '@/modules/snapshot/utils/xo-vm-snapshot.util.ts'
import { XO_LINKS } from '@/shared/constants.ts'
import VtsCardRowKeyValue from '@core/components/card/VtsCardRowKeyValue.vue'
import VtsStateHero from '@core/components/state-hero/VtsStateHero.vue'
import VtsStateHeroIllustration from '@core/components/state-hero/VtsStateHeroIllustration.vue'
import UiLink from '@core/components/ui/link/UiLink.vue'
import { useUiStore } from '@core/stores/ui.store.ts'
import { formatDateTime } from '@core/utils/time.util.ts'
import { computed } from 'vue'
import { I18nT, useI18n } from 'vue-i18n'

const { upgradeSnapshots } = defineProps<{
  checking: boolean
  currentVersion?: string
  upgradeSnapshots?: FrontXoVmSnapshot[]
}>()

const { t } = useI18n()

const uiStore = useUiStore()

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
</script>

<style lang="postcss" scoped>
.appliance-version-up-to-date {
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

  .content {
    display: flex;
    flex-direction: column;
    gap: 1.6rem;
    min-width: 0;
  }

  .title {
    display: flex;
    flex-direction: column;
    gap: 0.4rem;
  }

  .description {
    color: var(--color-neutral-txt-secondary);
  }
}
</style>
