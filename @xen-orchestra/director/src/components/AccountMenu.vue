<template>
  <VtsResponsiveMenu :title="t('dir:account')" placement="bottom-end">
    <template #trigger="{ isOpen, open, bindings }">
      <button v-bind="bindings" class="account-trigger" type="button" @click="open($event)">
        <UiAccountMenuButton :selected="isOpen" size="small" />
        <span class="account-name">
          <span class="typo-body-bold-small">{{ tenant.currentUser.name }}</span>
          <span class="typo-body-regular-small email">{{ tenant.currentUser.email }}</span>
        </span>
      </button>
    </template>
    <MenuItem
      v-for="user in tenant.users"
      :key="user.id"
      :checked="user.id === tenant.currentUserId"
      accent="neutral"
      icon="fa:circle-user"
      @click="tenant.currentUserId = user.id"
    >
      {{ user.name }}
    </MenuItem>
    <MenuItem accent="neutral" icon="fa:arrow-right-from-bracket">{{ t('action:log-out') }}</MenuItem>
  </VtsResponsiveMenu>
</template>

<script lang="ts" setup>
import { useTenantStore } from '@/stores/tenant.store.ts'
import MenuItem from '@core/components/menu/MenuItem.vue'
import VtsResponsiveMenu from '@core/components/menu/VtsResponsiveMenu.vue'
import UiAccountMenuButton from '@core/components/ui/account-menu-button/UiAccountMenuButton.vue'
import { useI18n } from 'vue-i18n'

const { t } = useI18n()
const tenant = useTenantStore()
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

  .email {
    color: var(--color-neutral-txt-secondary);
  }
}
</style>
