<template>
  <UiTitle>
    {{ t('dir:instances') }}
    <template #action>
      <UiButton
        accent="brand"
        left-icon="fa:plus"
        size="medium"
        variant="primary"
        @click="router.push('/instances/new')"
      >
        {{ t('dir:new-instance') }}
      </UiButton>
    </template>
  </UiTitle>
  <UiCard>
    <InstanceTable :instances="tenant.projectInstances" />
  </UiCard>
</template>

<script lang="ts" setup>
import InstanceTable from '@/components/InstanceTable.vue'
import { useTenantStore } from '@/stores/tenant.store.ts'
import UiButton from '@core/components/ui/button/UiButton.vue'
import UiCard from '@core/components/ui/card/UiCard.vue'
import UiTitle from '@core/components/ui/title/UiTitle.vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'

const { t } = useI18n()
const router = useRouter()
const tenant = useTenantStore()
</script>
