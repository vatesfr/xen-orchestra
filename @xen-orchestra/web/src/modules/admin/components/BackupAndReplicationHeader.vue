<template>
  <UiHeadBar icon="object:backup-archive">
    {{ t('backup-and-replication') }}
  </UiHeadBar>
  <TabList :label="t('backup-and-replication')">
    <RouterLink v-slot="{ isExactActive, href }" :to="{ name: '/admin/backup-and-replication/jobs' }" custom>
      <UiTabItem :active="isExactActive" :href tag="a">
        {{ t('jobs') }}
      </UiTabItem>
    </RouterLink>
    <RouterLink v-slot="{ isActive, href }" :to="{ name: '/admin/backup-and-replication/archives' }" custom>
      <UiTabItem :active="isActive" :href tag="a">
        {{ t('archives') }}
      </UiTabItem>
    </RouterLink>
    <RouterLink
      v-slot="{ isExactActive, href }"
      :to="{ name: '/admin/backup-and-replication/backup-repositories' }"
      custom
    >
      <UiTabItem :active="isExactActive" :href tag="a">
        {{ t('backup-repositories') }}
      </UiTabItem>
    </RouterLink>
    <RouterLink v-slot="{ isExactActive, href }" :to="{ name: '/admin/backup-and-replication/logs' }" custom>
      <UiTabItem :active="isExactActive" :href tag="a">
        {{ t('logs') }}
      </UiTabItem>
    </RouterLink>
    <RouterLink v-slot="{ isExactActive, href }" :to="{ name: '/admin/backup-and-replication/proxies' }" custom>
      <UiTabItem :active="isExactActive" :href tag="a">
        {{ t('proxies') }}
      </UiTabItem>
    </RouterLink>
  </TabList>
</template>

<script lang="ts" setup>
import TabList from '@core/components/tab-list/TabList.vue'
import UiHeadBar from '@core/components/ui/head-bar/UiHeadBar.vue'
import UiTabItem from '@core/components/ui/tab-item/UiTabItem.vue'
import { useI18n } from 'vue-i18n'

const { t } = useI18n()
</script>
