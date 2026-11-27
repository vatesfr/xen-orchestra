<template>
  <UiHeadBar icon="fa:satellite">
    {{ XOA_NAME }}
    <template #actions>
      <ApplianceHeaderActions />
    </template>
  </UiHeadBar>
</template>

<script lang="ts" setup>
import ApplianceHeaderActions from '@/modules/appliance/components/actions/ApplianceHeaderActions.vue'
import { XOA_NAME } from '@/shared/constants.ts'
import UiHeadBar from '@core/components/ui/head-bar/UiHeadBar.vue'
</script>
