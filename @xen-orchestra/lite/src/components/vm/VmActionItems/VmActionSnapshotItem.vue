<template>
  <VtsActionButton
    variant="tertiary"
    accent="brand"
    :busy="isSnapshotting"
    :disabled="isSnapshotting"
    icon="fa:camera"
    @click="handleSnapshot()"
  >
    {{ t('snapshot') }}
  </VtsActionButton>
</template>

<script lang="ts" setup>
import { isVmOperationPending } from '@/libs/vm.ts'
import { VM_OPERATION } from '@/libs/xen-api/xen-api.enums.ts'
import type { XenApiVm } from '@/libs/xen-api/xen-api.types.ts'
import { useXenApiStore } from '@/stores/xen-api.store.ts'
import VtsActionButton from '@core/components/action-button/VtsActionButton.vue'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const { vm } = defineProps<{
  vm: XenApiVm
}>()

const { t } = useI18n()

const isSnapshotting = computed(() => isVmOperationPending(vm, VM_OPERATION.SNAPSHOT))

const handleSnapshot = () =>
  useXenApiStore()
    .getXapi()
    .vm.snapshot({ [vm.$ref]: `${vm.name_label}_${new Date().toISOString()}` })
</script>
