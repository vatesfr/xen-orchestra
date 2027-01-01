<template>
  <VtsForgetButton
    :hint="forgetPifsErrorMessage"
    :disabled="!canForgetPifs"
    :busy="isForgettingPifs"
    :restricted="isForgetPifsRestricted"
    @click="forgetPifs()"
  />
</template>

<script lang="ts" setup>
import { usePifForget } from '@/modules/pif/composables/use-pif-forget.composable.ts'
import type { FrontXoPif } from '@/modules/pif/remote-resources/use-xo-pif-collection.ts'
import VtsForgetButton from '@core/components/forget-button/VtsForgetButton.vue'

const { pif } = defineProps<{
  pif: FrontXoPif
}>()

const { forgetPifs, canForgetPifs, isForgettingPifs, forgetPifsErrorMessage, isForgetPifsRestricted } = usePifForget(
  () => [pif]
)
</script>
