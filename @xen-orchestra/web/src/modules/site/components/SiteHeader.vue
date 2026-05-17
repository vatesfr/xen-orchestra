<template>
  <UiHeadBar icon="fa:satellite">
    {{ XOA_NAME }}
    <template #actions>
      <UiButton
        :busy="isConnectingPool"
        :restricted="isConnectPoolRestricted"
        accent="brand"
        left-icon="fa:plus"
        size="medium"
        variant="tertiary"
        @click="openPoolConnectionDrawer()"
      >
        {{ t('action:connect-pool') }}
      </UiButton>
      <VtsActionsMenu v-if="IS_XOA_BUILD" :label="t('more-actions')" size="medium" no-section-title>
        <ApplianceRestartXoServerButton />
      </VtsActionsMenu>
    </template>
  </UiHeadBar>
  <TabList v-if="!route.meta.hideTabs" :label="XOA_NAME">
    <RouterLink v-if="isAdmin" v-slot="{ isExactActive, href }" :to="{ name: '/(site)/dashboard' }" custom>
      <UiTabItem :active="isExactActive" :href tag="a">
        {{ t('dashboard') }}
      </UiTabItem>
    </RouterLink>
    <RouterLink v-slot="{ isExactActive, href }" :to="{ name: '/(site)/tasks' }" custom>
      <UiTabItem :active="isExactActive" :href tag="a">
        {{ t('tasks') }}
      </UiTabItem>
    </RouterLink>
    <RouterLink v-slot="{ isExactActive, href }" :to="{ name: '/(site)/pools' }" custom>
      <UiTabItem :active="isExactActive" :href tag="a">{{ t('pools') }}</UiTabItem>
    </RouterLink>
    <RouterLink v-slot="{ isExactActive, href }" :to="{ name: '/(site)/hosts' }" custom>
      <UiTabItem :active="isExactActive" :href tag="a">{{ t('hosts') }}</UiTabItem>
    </RouterLink>
    <RouterLink v-slot="{ isExactActive, href }" :to="{ name: '/(site)/vms' }" custom>
      <UiTabItem :active="isExactActive" :href tag="a">{{ t('vms') }}</UiTabItem>
    </RouterLink>
    <RouterLink v-slot="{ isExactActive, href }" :to="{ name: '/(site)/xen-orchestra/patches' }" custom>
      <TabItem :active="isExactActive" :href tag="a">{{ t('patches') }}</TabItem>
    </RouterLink>
  </TabList>
</template>

<script lang="ts" setup>
import ApplianceRestartXoServerButton from '@/modules/appliance/components/actions/restart-xo-server/ApplianceRestartXoServerButton.vue'
import { usePoolConnection } from '@/modules/pool/composables/use-pool-connection.composable.ts'
import { useCurrentUserPrivileges } from '@/modules/user/composables/use-current-user-privileges.composable.ts'
import { IS_XOA_BUILD, XOA_NAME } from '@/shared/constants.ts'
import VtsActionsMenu from '@core/components/menu/VtsActionsMenu.vue'
import TabList from '@core/components/tab-list/TabList.vue'
import UiButton from '@core/components/ui/button/UiButton.vue'
import UiHeadBar from '@core/components/ui/head-bar/UiHeadBar.vue'
import UiTabItem from '@core/components/ui/tab-item/UiTabItem.vue'
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'

const { t } = useI18n()
const route = useRoute()

const { openPoolConnectionDrawer, isConnectingPool, isConnectPoolRestricted } = usePoolConnection()

const { isAdmin } = useCurrentUserPrivileges()
</script>
