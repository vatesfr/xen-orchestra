<template>
  <VtsResponsiveMenu :title="t('dir:project')" placement="bottom-start">
    <template #trigger="{ isOpen, open, bindings }">
      <UiDropdownButton
        v-bind="bindings"
        :selected="isOpen"
        class="switcher"
        icon="fa:layer-group"
        size="medium"
        variant="secondary"
        @click="open($event)"
      >
        <span class="switcher-label">
          <span class="typo-body-regular-small org">{{ tenant.organization.name }}</span>
          <span class="typo-body-bold-small">{{ tenant.currentProject.name }}</span>
        </span>
      </UiDropdownButton>
    </template>
    <MenuItem
      v-for="{ project, role } in tenant.myProjects"
      :key="project.id"
      :checked="project.id === tenant.currentProjectId"
      accent="neutral"
      icon="fa:layer-group"
      @click="tenant.switchProject(project.id)"
    >
      <span class="project-row">
        <span>{{ project.name }}</span>
        <span class="typo-body-regular-small role">{{ role }}</span>
      </span>
    </MenuItem>
  </VtsResponsiveMenu>
</template>

<script lang="ts" setup>
import { useTenantStore } from '@/stores/tenant.store.ts'
import MenuItem from '@core/components/menu/MenuItem.vue'
import VtsResponsiveMenu from '@core/components/menu/VtsResponsiveMenu.vue'
import UiDropdownButton from '@core/components/ui/dropdown-button/UiDropdownButton.vue'
import { useI18n } from 'vue-i18n'

const { t } = useI18n()
const tenant = useTenantStore()
</script>

<style lang="postcss" scoped>
.switcher {
  width: 100%;
}

.switcher-label {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  text-align: start;

  .org {
    color: var(--color-neutral-txt-secondary);
  }
}

.project-row {
  display: flex;
  gap: 1.6rem;
  align-items: baseline;

  .role {
    color: var(--color-neutral-txt-secondary);
    text-transform: capitalize;
  }
}
</style>
