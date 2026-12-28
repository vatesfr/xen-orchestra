<template>
  <CoreLayout hide-connection-error class="app-layout">
    <template #header-start>
      <RouterLink class="logo-link" to="/">
        <VtsIcon name="fa:city" size="medium" />
        <UiLogoText :text="portal.branding.name" />
      </RouterLink>
      <UiButtonIcon
        :target-scale="1.8"
        accent="brand"
        icon="fa:bars"
        size="medium"
        @click="leftSidebar.toggleExpand()"
      />
    </template>
    <template #header-end>
      <AccountMenu />
    </template>
    <template #left-sidebar>
      <VtsLayoutSidebar side="left" :show-lock="false">
        <template v-if="portal.projects.length > 0" #header>
          <ProjectSwitcher />
        </template>
        <nav class="portal-nav" :aria-label="t('dir:dashboard')">
          <ul class="nav-links">
            <MenuItem
              v-for="item in items"
              :key="item.to"
              :checked="isActive(item.to)"
              accent="neutral"
              :icon="item.icon"
            >
              <UiLink :to="item.to" size="small" class="nav-link">{{ item.label }}</UiLink>
            </MenuItem>
          </ul>
        </nav>
      </VtsLayoutSidebar>
    </template>
    <template #content>
      <div class="page">
        <UiAlert v-if="portal.error" accent="danger">{{ portal.error }}</UiAlert>
        <slot />
      </div>
    </template>
  </CoreLayout>
</template>

<script lang="ts" setup>
import AccountMenu from '@/components/AccountMenu.vue'
import ProjectSwitcher from '@/components/ProjectSwitcher.vue'
import { usePortalStore } from '@/stores/portal.store.ts'
import VtsIcon from '@core/components/icon/VtsIcon.vue'
import VtsLayoutSidebar from '@core/components/layout/VtsLayoutSidebar.vue'
import MenuItem from '@core/components/menu/MenuItem.vue'
import UiAlert from '@core/components/ui/alert/UiAlert.vue'
import UiButtonIcon from '@core/components/ui/button-icon/UiButtonIcon.vue'
import UiLink from '@core/components/ui/link/UiLink.vue'
import UiLogoText from '@core/components/ui/logo-text/UiLogoText.vue'
import type { IconName } from '@core/icons'
import CoreLayout from '@core/layouts/CoreLayout.vue'
import { useLeftSidebarStore } from '@core/packages/sidebar'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'

defineSlots<{ default(): any }>()

const { t } = useI18n()
const portal = usePortalStore()
const leftSidebar = useLeftSidebarStore()
const route = useRoute()

const items = computed<{ label: string; to: string; icon: IconName }[]>(() => [
  ...(portal.projects.length > 0
    ? ([
        { label: t('dir:dashboard'), to: '/', icon: 'fa:bars-progress' },
        { label: t('dir:instances'), to: '/instances', icon: 'fa:server' },
        { label: t('dir:usage'), to: '/usage', icon: 'fa:file-csv' },
      ] as const)
    : []),
  { label: t('dir:groups'), to: '/groups', icon: 'fa:user-astronaut' },
  ...(portal.me?.isProviderAdmin
    ? ([{ label: t('dir:catalog'), to: '/admin/images', icon: 'fa:layer-group' }] as const)
    : []),
])

const isActive = (to: string) => (to === '/' ? route.path === '/' : route.path.startsWith(to))
</script>

<style lang="postcss" scoped>
.app-layout {
  .logo-link {
    display: flex;
    align-items: center;
    gap: 0.8rem;
    text-decoration: none;
    color: var(--color-brand-txt-base);
  }

  .page {
    padding: 2.4rem;
    display: flex;
    flex-direction: column;
    gap: 2.4rem;
    max-width: 136rem;
    width: 100%;
    box-sizing: border-box;
  }

  .portal-nav {
    padding: 0.8rem 0;
  }

  .nav-links {
    list-style: none;
    margin: 0;
    padding: 0;
  }

  .nav-link {
    width: 100%;
  }
}
</style>
