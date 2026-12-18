<template>
  <UiModal accent="warning" icon="status:warning-picto" @confirm="emit('confirm')" @dismiss="emit('cancel')">
    <template #title>{{ t('os-updates:upgrade-confirm-title') }}</template>

    <template #content>
      <div class="content">
        <section class="packages">
          <span class="typo-body-bold">{{ t('os-updates:upgrade-confirm-chosen', chosenPackages.length) }}</span>
          <UiCollapsibleList tag="ul" :total-items="chosenPackages.length" class="list typo-body-regular-small">
            <li v-for="packageName of chosenPackages" :key="packageName">{{ packageName }}</li>
          </UiCollapsibleList>
        </section>
        <section v-if="dependencyPackages.length > 0" class="packages">
          <span class="typo-body-bold">{{
            t('os-updates:upgrade-confirm-dependencies', dependencyPackages.length)
          }}</span>
          <UiCollapsibleList tag="ul" :total-items="dependencyPackages.length" class="list typo-body-regular-small">
            <li v-for="packageName of dependencyPackages" :key="packageName">{{ packageName }}</li>
          </UiCollapsibleList>
        </section>
        <p v-if="reboot">{{ t('os-updates:upgrade-confirm-reboot') }}</p>
      </div>
    </template>

    <template #buttons>
      <VtsOverlayCancelButton @click="emit('cancel')">{{ t('action:go-back') }}</VtsOverlayCancelButton>
      <VtsOverlayConfirmButton>{{ t('action:start-upgrade') }}</VtsOverlayConfirmButton>
    </template>
  </UiModal>
</template>

<script lang="ts" setup>
import VtsOverlayCancelButton from '@core/components/overlay/VtsOverlayCancelButton.vue'
import VtsOverlayConfirmButton from '@core/components/overlay/VtsOverlayConfirmButton.vue'
import UiCollapsibleList from '@core/components/ui/collapsible-list/UiCollapsibleList.vue'
import UiModal from '@core/components/ui/modal/UiModal.vue'
import { useI18n } from 'vue-i18n'

defineProps<{
  /** the packages the user chose (all, the security updates or the selection) */
  chosenPackages: string[]
  /** the packages the upgrade adds on its own: dependencies, upgraded or newly installed */
  dependencyPackages: string[]
  reboot: boolean
}>()

const emit = defineEmits<{
  confirm: []
  cancel: []
}>()

const { t } = useI18n()
</script>

<style lang="postcss" scoped>
.content {
  display: flex;
  flex-direction: column;
  gap: 1.6rem;
}

.packages {
  display: flex;
  flex-direction: column;
  gap: 0.4rem;

  .list {
    margin: 0;
    padding-inline-start: 1.6rem;
    overflow-wrap: anywhere;
  }
}
</style>
