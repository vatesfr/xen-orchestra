<template>
  <CoreLayout hide-connection-error class="app-layout">
    <template #header-start>
      <RouterLink class="logo-link" to="/">
        <VtsIcon name="fa:city" size="medium" class="logo-icon" />
        <UiLogoText :text="tenant.branding.name" />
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
      <UiLink :href="tenant.branding.supportUrl" icon="fa:headset" size="medium">{{ t('dir:help-support') }}</UiLink>
      <AccountMenu />
    </template>
    <template #left-sidebar>
      <VtsLayoutSidebar side="left" :show-lock="false">
        <template #header>
          <ProjectSwitcher />
        </template>
        <nav class="portal-nav">
          <section v-for="section in sections" :key="section.title" class="nav-section">
            <div class="section-title typo-h6">{{ section.title }}</div>
            <ul class="nav-links">
              <MenuItem
                v-for="item in section.items"
                :key="item.to"
                :checked="isActive(item.to)"
                accent="neutral"
                :icon="item.icon"
              >
                <UiLink :to="item.to" size="small" class="nav-link">
                  {{ item.label }}
                  <UiCounter
                    v-if="item.counter !== undefined"
                    :value="item.counter"
                    accent="neutral"
                    size="small"
                    variant="secondary"
                  />
                </UiLink>
              </MenuItem>
            </ul>
          </section>
        </nav>
      </VtsLayoutSidebar>
    </template>
    <template #content>
      <div class="page">
        <slot />
      </div>
    </template>
  </CoreLayout>
</template>

<script lang="ts" setup>
import AccountMenu from '@/components/AccountMenu.vue'
import ProjectSwitcher from '@/components/ProjectSwitcher.vue'
import { useTenantStore } from '@/stores/tenant.store.ts'
import VtsIcon from '@core/components/icon/VtsIcon.vue'
import VtsLayoutSidebar from '@core/components/layout/VtsLayoutSidebar.vue'
import MenuItem from '@core/components/menu/MenuItem.vue'
import UiButtonIcon from '@core/components/ui/button-icon/UiButtonIcon.vue'
import UiCounter from '@core/components/ui/counter/UiCounter.vue'
import UiLink from '@core/components/ui/link/UiLink.vue'
import UiLogoText from '@core/components/ui/logo-text/UiLogoText.vue'
import type { IconName } from '@core/icons'
import CoreLayout from '@core/layouts/CoreLayout.vue'
import { useLeftSidebarStore } from '@core/packages/sidebar'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'

defineSlots<{ default(): any }>()

const route = useRoute()
const isActive = (to: string) => (to === '/' ? route.path === '/' : route.path.startsWith(to))

const { t } = useI18n()
const tenant = useTenantStore()
const leftSidebar = useLeftSidebarStore()

const sections = computed<
  { title: string; items: { label: string; to: string; icon: IconName; counter?: number }[] }[]
>(() => [
  {
    title: t('dir:project'),
    items: [
      { label: t('dir:dashboard'), to: '/', icon: 'fa:bars-progress' },
      { label: t('dir:instances'), to: '/instances', icon: 'fa:server', counter: tenant.projectInstances.length },
      { label: t('dir:networking'), to: '/networking', icon: 'fa:network-wired' },
      { label: t('dir:usage-costs'), to: '/usage', icon: 'fa:file-csv' },
    ],
  },
  {
    title: t('dir:settings'),
    items: [
      { label: t('dir:members'), to: '/members', icon: 'fa:user-astronaut' },
      { label: t('dir:ssh-api-keys'), to: '/keys', icon: 'fa:key' },
    ],
  },
])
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
  }

  .portal-nav {
    display: flex;
    flex-direction: column;
    gap: 1.6rem;
    padding: 0.8rem 0;
  }

  .section-title {
    color: var(--color-neutral-txt-secondary);
    padding: 0 1.6rem 0.4rem;
    text-transform: uppercase;
  }

  .nav-links {
    list-style: none;
    margin: 0;
    padding: 0;
  }

  .nav-link {
    display: flex;
    justify-content: space-between;
    width: 100%;
  }
}
</style>
