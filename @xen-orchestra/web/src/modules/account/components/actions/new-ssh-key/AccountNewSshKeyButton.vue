<template>
  <UiButton
    :busy="isCreatingSshKey"
    :restricted="isNewSshKeyRestricted"
    accent="brand"
    left-icon="fa:plus"
    size="medium"
    variant="primary"
    @click="openNewSshKeyDrawer()"
  >
    {{ t('new') }}
  </UiButton>
</template>

<script lang="ts" setup>
import { useNewSshKey } from '@/modules/account/composables/use-new-ssh-key.composable.ts'
import UiButton from '@core/components/ui/button/UiButton.vue'
import type { XoUser } from '@vates/types'
import { useI18n } from 'vue-i18n'

const { user } = defineProps<{
  user: XoUser
}>()

const { t } = useI18n()

const { openNewSshKeyDrawer, isCreatingSshKey, isNewSshKeyRestricted } = useNewSshKey(() => user)
</script>
