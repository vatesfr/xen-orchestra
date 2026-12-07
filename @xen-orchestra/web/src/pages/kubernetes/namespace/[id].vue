<template>
  <VtsStateHero v-if="namespace === undefined" format="page" type="not-found" size="large">
    {{ t('object-not-found', { id: route.params.id }) }}
  </VtsStateHero>
  <NamespaceHeader v-else :name="namespace.name" />
</template>

<script setup lang="ts">
import NamespaceHeader from '@/modules/kubernetes/components/NamespaceHeader.vue'
import type { XoKubernetesNamespace } from '@/modules/kubernetes/types/xo-kubernetes.type.ts'
import VtsStateHero from '@core/components/state-hero/VtsStateHero.vue'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'

const route = useRoute<'/kubernetes/namespace/[id]'>()

const { t } = useI18n()

// TODO: look the namespace up by `route.params.id` once the /namespaces API endpoint exists; until then none is found
const namespace = computed((): XoKubernetesNamespace | undefined => undefined)
</script>
