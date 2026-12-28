<template>
  <VtsResponsiveMenu :title="t('dir:project')" placement="bottom-start">
    <template #trigger="{ isOpen, open, bindings }">
      <UiDropdownButton
        v-bind="bindings"
        :selected="isOpen"
        class="switcher"
        icon="fa:layer-group"
        size="medium"
        variant="secondary"
        @click="open($event)"
      >
        <span class="switcher-label">
          <span class="typo-body-regular-small muted">{{ portal.currentGroup?.organization ?? '-' }}</span>
          <span class="typo-body-bold-small">{{ portal.currentGroup?.project ?? '-' }}</span>
        </span>
      </UiDropdownButton>
    </template>
    <MenuItem
      v-for="group in portal.projects"
      :key="group.id"
      :checked="group.id === portal.currentGroup?.id"
      accent="neutral"
      icon="fa:layer-group"
      @click="portal.selectGroup(group.id)"
    >
      {{ group.organization }} / {{ group.project }}
    </MenuItem>
  </VtsResponsiveMenu>
</template>

<script lang="ts" setup>
import { usePortalStore } from '@/stores/portal.store.ts'
import MenuItem from '@core/components/menu/MenuItem.vue'
import VtsResponsiveMenu from '@core/components/menu/VtsResponsiveMenu.vue'
import UiDropdownButton from '@core/components/ui/dropdown-button/UiDropdownButton.vue'
import { useI18n } from 'vue-i18n'

const { t } = useI18n()
const portal = usePortalStore()
</script>

<style lang="postcss" scoped>
.switcher {
  width: 100%;
}

.switcher-label {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  text-align: start;
}

.muted {
  color: var(--color-neutral-txt-secondary);
}
</style>
