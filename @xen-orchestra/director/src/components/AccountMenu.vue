<template>
  <VtsResponsiveMenu :title="t('dir:account')" placement="bottom-end">
    <template #trigger="{ isOpen, open, bindings }">
      <button v-bind="bindings" class="account-trigger" type="button" @click="open($event)">
        <UiAccountMenuButton :selected="isOpen" size="small" />
        <span class="account-name">
          <span class="typo-body-bold-small">{{ portal.me?.name }}</span>
          <span class="typo-body-regular-small muted">{{ portal.me?.email }}</span>
        </span>
      </button>
    </template>
    <MenuItem accent="neutral" icon="fa:arrow-right-from-bracket" @click="logout()">{{ t('dir:logout') }}</MenuItem>
  </VtsResponsiveMenu>
</template>

<script lang="ts" setup>
import { usePortalStore } from '@/stores/portal.store.ts'
import MenuItem from '@core/components/menu/MenuItem.vue'
import VtsResponsiveMenu from '@core/components/menu/VtsResponsiveMenu.vue'
import UiAccountMenuButton from '@core/components/ui/account-menu-button/UiAccountMenuButton.vue'
import { useI18n } from 'vue-i18n'

const { t } = useI18n()
const portal = usePortalStore()

function logout() {
  window.location.href = '/auth/logout'
}
</script>

<style lang="postcss" scoped>
.account-trigger {
  display: flex;
  align-items: center;
  gap: 0.8rem;
  background: none;
  border: none;
  padding: 0;
  cursor: pointer;
  color: inherit;

  .account-name {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
  }
}

.muted {
  color: var(--color-neutral-txt-secondary);
}
</style>
