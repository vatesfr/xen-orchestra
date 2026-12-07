<template>
  <VtsStateHero v-if="pod === undefined" format="page" type="not-found" size="large">
    {{ t('object-not-found', { id: route.params.id }) }}
  </VtsStateHero>
  <PodHeader v-else :name="pod.name" />
</template>

<script setup lang="ts">
import PodHeader from '@/modules/kubernetes/components/PodHeader.vue'
import type { XoKubernetesPod } from '@/modules/kubernetes/types/xo-kubernetes.type.ts'
import VtsStateHero from '@core/components/state-hero/VtsStateHero.vue'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'

const route = useRoute<'/kubernetes/pod/[id]'>()

const { t } = useI18n()

// TODO: look the pod up by `route.params.id` once the /pods API endpoint exists; until then none is found
const pod = computed((): XoKubernetesPod | undefined => undefined)
</script>
