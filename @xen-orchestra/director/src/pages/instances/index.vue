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
        {{ t('dir:create-instance') }}
      </UiButton>
    </template>
  </UiTitle>
  <p class="typo-body-regular muted">
    {{
      t(
        'dir:instances-in-group',
        { n: portal.instances.length, group: portal.currentGroup?.path },
        portal.instances.length
      )
    }}
  </p>
  <UiCard>
    <InstanceTable :instances="portal.instances" />
  </UiCard>
</template>

<script lang="ts" setup>
import InstanceTable from '@/components/InstanceTable.vue'
import { usePortalStore } from '@/stores/portal.store.ts'
import UiButton from '@core/components/ui/button/UiButton.vue'
import UiCard from '@core/components/ui/card/UiCard.vue'
import UiTitle from '@core/components/ui/title/UiTitle.vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'

const { t } = useI18n()
const router = useRouter()
const portal = usePortalStore()
</script>

<style lang="postcss" scoped>
.muted {
  margin: -1.6rem 0 0;
  color: var(--color-neutral-txt-secondary);
}
</style>
