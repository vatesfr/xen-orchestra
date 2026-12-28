<template>
  <VtsActionButton
    v-if="isHalted || isRunning"
    variant="tertiary"
    accent="brand"
    icon="fa:play"
    :busy="isRunning"
    :restricted="isRestricted"
    @click="startJob()"
  >
    {{ t('action:start') }}
  </VtsActionButton>
</template>

<script lang="ts" setup>
import { useXoVmStartJob } from '@/modules/vm/jobs/xo-vm-start.job.ts'
import type { FrontXoVm } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import { isVmAllowingOperation } from '@/modules/vm/utils/xo-vm.util.ts'
import VtsActionButton from '@core/components/action-button/VtsActionButton.vue'
import { IK_CLOSE_MENU } from '@core/utils/injection-keys.util.ts'
import { VM_OPERATIONS } from '@vates/types'
import { computed, inject } from 'vue'
import { useI18n } from 'vue-i18n'

const { vm } = defineProps<{
  vm: FrontXoVm
}>()

const { t } = useI18n()

const { run: start, isRunning, isRestricted } = useXoVmStartJob(() => [vm])

const isHalted = computed(() => isVmAllowingOperation(vm, VM_OPERATIONS.START))

const closeMenu = inject(IK_CLOSE_MENU, undefined)

function startJob() {
  start()
  closeMenu?.()
}
</script>
