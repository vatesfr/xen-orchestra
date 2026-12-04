<template>
  <NodeReconciliationPauseButton :node />
  <NodeReconciliationResumeButton :node />
</template>

<script lang="ts" setup>
import NodeReconciliationPauseButton from '@/modules/kubernetes/components/actions/node/NodeReconciliationPauseButton.vue'
import NodeReconciliationResumeButton from '@/modules/kubernetes/components/actions/node/NodeReconciliationResumeButton.vue'
import type { XoKubernetesNode } from '@/modules/kubernetes/types/xo-kubernetes.type.ts'

defineProps<{
  node: XoKubernetesNode
}>()
</script>
