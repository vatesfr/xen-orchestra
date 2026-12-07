<template>
  <div class="cluster-form-fields">
    <UiTitle class="section-title">{{ t('general-information') }}</UiTitle>

    <span class="typo-body-regular-small required-hint">{{ t('field:required') }}</span>

    <div class="fields">
      <div class="row">
        <div class="column">
          <ClusterFormTextInput v-bind="bindings.name" />
          <VtsInputWrapper v-if="tags !== undefined" :label="t('tags')">
            <UiTagsList>
              <VtsTag v-for="tag in tags" :key="tag" :value="tag" />
            </UiTagsList>
          </VtsInputWrapper>
          <ClusterFormTextInput v-else v-bind="bindings.tags" />
        </div>
        <FormTextarea v-bind="bindings.description" />
      </div>

      <div class="row">
        <ClusterFormSelect v-bind="bindings.version" />
      </div>

      <UiAlert accent="info" wrap>{{ t('control-plane-replicas-hint') }}</UiAlert>

      <div class="row">
        <ClusterFormNumberInput v-bind="bindings.controlPlaneReplicas" />
        <ClusterFormNumberInput v-bind="bindings.workerReplicas" />
      </div>

      <div class="row">
        <ClusterFormTextInput v-bind="bindings.controlPlaneIp" />
        <ClusterFormTextInput v-bind="bindings.vmNamePrefix" />
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import ClusterFormNumberInput from '@/modules/kubernetes/components/form/create-cluster/inputs/ClusterFormNumberInput.vue'
import ClusterFormSelect from '@/modules/kubernetes/components/form/create-cluster/inputs/ClusterFormSelect.vue'
import ClusterFormTextInput from '@/modules/kubernetes/components/form/create-cluster/inputs/ClusterFormTextInput.vue'
import type { KubernetesClusterForm } from '@/modules/kubernetes/form/create-cluster/use-create-kubernetes-cluster-form.ts'
import FormTextarea from '@/shared/components/form/FormTextarea.vue'
import VtsInputWrapper from '@core/components/input-wrapper/VtsInputWrapper.vue'
import VtsTag from '@core/components/tag/VtsTag.vue'
import UiAlert from '@core/components/ui/alert/UiAlert.vue'
import UiTagsList from '@core/components/ui/tag/UiTagsList.vue'
import UiTitle from '@core/components/ui/title/UiTitle.vue'
import { useI18n } from 'vue-i18n'

defineProps<{
  bindings: KubernetesClusterForm['bindings']
  // The tags of an edited cluster, shown as they are instead of the tags input
  tags?: string[]
}>()

const { t } = useI18n()
</script>

<style lang="postcss" scoped>
.cluster-form-fields {
  .section-title {
    margin-block-end: 2.4rem;
  }

  .required-hint::before {
    content: '* ';
    color: var(--color-brand-txt-base);
  }

  .fields {
    display: flex;
    flex-direction: column;
    gap: 2.4rem;
    margin-block-start: 2.4rem;
  }

  .row {
    display: flex;
    align-items: start;
    flex-direction: column;
    gap: 2.4rem;

    & > * {
      width: 100%;
      min-width: 0;
    }

    @media (--medium-or-large) {
      flex-direction: row;
      max-width: 88rem;

      & > * {
        width: calc(50% - 1.2rem);
      }
    }
  }

  .column {
    display: flex;
    flex-direction: column;
    gap: 2.4rem;
  }
}
</style>
