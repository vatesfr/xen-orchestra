<template>
  <nav class="administration-menu" :aria-label="t('administration')">
    <section v-for="(section, index) in sections" :key="index" class="menu-section">
      <div class="section-title typo-h6">{{ section.title }}</div>
      <ul class="menu-links">
        <MenuItem v-for="(item, itemIndex) in section.items" :key="itemIndex" accent="neutral">
          <UiLink size="small" class="menu-link" :href="item.href" :to="item.to" @click="closeSidebarOnSmallScreen()">
            {{ item.label }}
            <BetaBadge v-if="item.isBeta" />
          </UiLink>
        </MenuItem>
      </ul>
    </section>
  </nav>
</template>

<script lang="ts" setup>
import BetaBadge from '@/shared/components/BetaBadge.vue'
import { IS_XOA_BUILD, XOA_NAME } from '@/shared/constants.ts'
import MenuItem from '@core/components/menu/MenuItem.vue'
import UiLink from '@core/components/ui/link/UiLink.vue'
import { useLeftSidebarStore } from '@core/packages/sidebar'
import { useUiStore } from '@core/stores/ui.store.ts'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { RouteLocationRaw } from 'vue-router'

type AdminMenuSection = {
  title: string
  items: {
    label: string
    href: string | undefined
    to: RouteLocationRaw | undefined
    isBeta?: boolean
  }[]
}

const { t } = useI18n()

const uiStore = useUiStore()
const leftSidebar = useLeftSidebarStore()

function closeSidebarOnSmallScreen() {
  if (uiStore.isSmall) {
    leftSidebar.toggleExpand(false)
  }
}

const settingsItems = computed(() => {
  const items: AdminMenuSection['items'] = [
    { label: t('plugins'), href: undefined, to: { name: '/admin/plugins' } },
    // the OS updates work on any Debian-based server, not only the appliance
    { label: t('os-updates'), href: undefined, to: { name: '/admin/settings/os-updates' } },
  ]

  if (IS_XOA_BUILD) {
    items.push({ label: XOA_NAME, href: undefined, to: { name: '/admin/settings/xoa' } })
  }

  return items
})

const sections = computed<AdminMenuSection[]>(() => [
  {
    title: t('backup-and-replication'),
    items: [
      { label: t('jobs'), href: undefined, to: { name: '/admin/backup-and-replication/jobs' } },
      { label: t('archives'), href: undefined, to: { name: '/admin/backup-and-replication/archives' } },
      {
        label: t('backup-repositories'),
        href: undefined,
        to: { name: '/admin/backup-and-replication/backup-repositories' },
      },
      { label: t('logs'), href: undefined, to: { name: '/admin/backup-and-replication/logs' } },
      { label: t('proxies'), href: undefined, to: { name: '/admin/backup-and-replication/proxies' } },
    ],
  },
  {
    title: t('v2v'),
    items: [{ label: t('migrate-vms'), href: undefined, to: { name: '/admin/v2v/migrate' } }],
  },
  {
    title: t('user-management'),
    items: [
      { label: t('users'), href: undefined, to: { name: '/admin/user-management/users' }, isBeta: true },
      { label: t('groups'), href: undefined, to: { name: '/admin/user-management/groups' }, isBeta: true },
      { label: t('roles'), href: undefined, to: { name: '/admin/user-management/roles' }, isBeta: true },
      {
        label: t('ldap-auth-providers'),
        href: undefined,
        to: { name: '/admin/plugins', query: { 'qb.plugins': 'name:/^auth-/' } },
      },
    ],
  },
  {
    title: t('settings'),
    items: settingsItems.value,
  },
])
</script>

<style lang="postcss" scoped>
.administration-menu {
  display: flex;
  height: 100%;
  flex-direction: column;
  color: var(--color-neutral-txt-primary);
  background-color: var(--color-neutral-background-primary);

  .section-title {
    margin: 0;
    padding: 0.8rem 0.8rem 0.4rem 1.2rem;
    color: var(--color-neutral-txt-secondary);
    border-block-end: 0.1rem solid var(--color-neutral-border);
    background-color: var(--color-neutral-background-secondary);
  }

  .menu-section:first-child .section-title {
    border-block-start: 0.1rem solid var(--color-neutral-border);
  }

  .menu-links {
    margin: 0;
    padding: 0.4rem 0;

    .menu-link {
      flex-grow: 1;
      padding-block: 1.2rem;
      text-decoration: none;
    }
  }
}
</style>
