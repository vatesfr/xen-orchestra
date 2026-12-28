<template>
  <UiButton
    :busy="isCreatingAuthenticationToken"
    accent="brand"
    left-icon="fa:plus"
    size="medium"
    variant="primary"
    @click="openNewAuthenticationTokenDrawer()"
  >
    {{ t('new') }}
  </UiButton>
</template>

<script lang="ts" setup>
import { useNewAuthenticationToken } from '@/modules/account/composables/use-new-authentication-token.composable.ts'
import UiButton from '@core/components/ui/button/UiButton.vue'
import { useI18n } from 'vue-i18n'

const { t } = useI18n()

const { openNewAuthenticationTokenDrawer, isCreatingAuthenticationToken } = useNewAuthenticationToken()
</script>
