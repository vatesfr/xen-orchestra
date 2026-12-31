<template>
  <SiteConnectPoolButton />
  <ApplianceRestartXoServerButton v-if="IS_XOA_BUILD" />
</template>

<script setup lang="ts">
import ApplianceRestartXoServerButton from '@/modules/appliance/components/actions/restart-xo-server/ApplianceRestartXoServerButton.vue'
import SiteConnectPoolButton from '@/modules/site/components/actions/connect-pool/SiteConnectPoolButton.vue'
import { IS_XOA_BUILD } from '@/shared/constants.ts'
</script>
