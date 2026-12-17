<template>
  <UiTitle>
    {{ t('dir:members') }}
    <template #action>
      <UiButton
        :disabled="!tenant.currentUser.isOrganizationAdmin"
        accent="brand"
        left-icon="fa:plus"
        size="medium"
        variant="primary"
      >
        {{ t('dir:add-people') }}
      </UiButton>
    </template>
  </UiTitle>
  <p class="typo-body-regular subtitle">
    {{ t('dir:members-subtitle', { project: tenant.currentProject.name, organization: tenant.organization.name }) }}
  </p>

  <div class="columns">
    <div class="main-column">
      <UiCard>
        <UiCardTitle>
          {{ tenant.currentProject.name }}
          <template #info
            ><UiCounter :value="projectMembers.length" accent="neutral" size="small" variant="secondary"
          /></template>
          <template #description>{{ t('dir:project-roles-description') }}</template>
        </UiCardTitle>
        <VtsTable>
          <thead>
            <tr>
              <VtsHeaderCell>{{ t('dir:member') }}</VtsHeaderCell>
              <VtsHeaderCell>{{ t('dir:role') }}</VtsHeaderCell>
            </tr>
          </thead>
          <tbody>
            <VtsRow v-for="{ user, role, viaOrganization } in projectMembers" :key="user.id">
              <VtsTextCell>
                <span class="member-name">
                  {{ user.name }}
                  <UiTag v-if="user.id === tenant.currentUserId" accent="neutral" variant="secondary">{{
                    t('dir:you')
                  }}</UiTag>
                  <span class="typo-body-regular-small muted">· {{ user.email }}</span>
                </span>
              </VtsTextCell>
              <UiTableCell>
                <UiTag
                  :accent="viaOrganization ? 'brand' : 'info'"
                  variant="secondary"
                  :icon="viaOrganization ? 'fa:building' : undefined"
                >
                  {{ viaOrganization ? t('dir:admin-via-organization') : ROLE_LABEL[role] }}
                </UiTag>
              </UiTableCell>
            </VtsRow>
          </tbody>
        </VtsTable>
      </UiCard>

      <UiCard>
        <UiCardTitle>
          {{ tenant.organization.name }}
          <template #info
            ><UiCounter :value="tenant.users.length" accent="neutral" size="small" variant="secondary"
          /></template>
          <template #description>{{ t('dir:organization-admins-description') }}</template>
        </UiCardTitle>
        <VtsTable>
          <tbody>
            <VtsRow v-for="user in tenant.users" :key="user.id">
              <VtsTextCell>
                {{ user.name }}
                <span class="typo-body-regular-small muted"> · {{ user.email }}</span>
              </VtsTextCell>
              <UiTableCell>
                <UiTag v-if="user.isOrganizationAdmin" accent="brand" variant="secondary">{{
                  t('dir:organization-admin')
                }}</UiTag>
              </UiTableCell>
            </VtsRow>
          </tbody>
        </VtsTable>
      </UiCard>
    </div>

    <div class="side-column">
      <span class="typo-h6 muted">{{ t('dir:project-roles') }}</span>
      <UiCard v-for="role in ROLES" :key="role.id">
        <span class="role-title"
          ><VtsIcon :name="role.icon" size="medium" />
          <span class="typo-body-bold">{{ ROLE_LABEL[role.id] }}</span></span
        >
        <span class="typo-body-regular-small muted">{{ t(`dir:role-${role.id}-description`) }}</span>
      </UiCard>
      <UiInfo accent="locked" size="small">{{ t('dir:roles-enforced') }}</UiInfo>
    </div>
  </div>
</template>

<script lang="ts" setup>
import type { ProjectRole } from '@/shared/types.ts'
import { useTenantStore } from '@/stores/tenant.store.ts'
import VtsIcon from '@core/components/icon/VtsIcon.vue'
import VtsHeaderCell from '@core/components/table/cells/VtsHeaderCell.vue'
import VtsTextCell from '@core/components/table/cells/VtsTextCell.vue'
import VtsRow from '@core/components/table/VtsRow.vue'
import VtsTable from '@core/components/table/VtsTable.vue'
import UiButton from '@core/components/ui/button/UiButton.vue'
import UiCard from '@core/components/ui/card/UiCard.vue'
import UiCardTitle from '@core/components/ui/card-title/UiCardTitle.vue'
import UiCounter from '@core/components/ui/counter/UiCounter.vue'
import UiInfo from '@core/components/ui/info/UiInfo.vue'
import UiTableCell from '@core/components/ui/table-cell/UiTableCell.vue'
import UiTag from '@core/components/ui/tag/UiTag.vue'
import UiTitle from '@core/components/ui/title/UiTitle.vue'
import type { IconName } from '@core/icons'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const { t } = useI18n()
const tenant = useTenantStore()

const ROLE_LABEL: Record<ProjectRole, string> = { viewer: 'Viewer', member: 'Member', admin: 'Admin' }
const ROLES: { id: ProjectRole; icon: IconName }[] = [
  { id: 'viewer', icon: 'fa:eye' },
  { id: 'member', icon: 'fa:gear' },
  { id: 'admin', icon: 'fa:user-astronaut' },
]

const projectMembers = computed(() =>
  tenant.users
    .map(user => {
      const explicit = tenant.currentProject.members.find(m => m.userId === user.id)?.role
      const role = tenant.roleOf(user.id, tenant.currentProject)
      return role === undefined
        ? undefined
        : { user, role, viaOrganization: user.isOrganizationAdmin && explicit !== 'admin' }
    })
    .filter((entry): entry is NonNullable<typeof entry> => entry !== undefined)
)
</script>

<style lang="postcss" scoped>
.subtitle {
  margin: -1.6rem 0 0;
  color: var(--color-neutral-txt-secondary);
}

.columns {
  display: grid;
  grid-template-columns: minmax(0, 2fr) minmax(28rem, 1fr);
  gap: 1.6rem;
  align-items: start;

  @media (--small-or-medium) {
    grid-template-columns: minmax(0, 1fr);
  }
}

.main-column,
.side-column {
  display: flex;
  flex-direction: column;
  gap: 1.6rem;
}

.member-name {
  display: inline-flex;
  align-items: center;
  gap: 0.8rem;
}

.role-title {
  display: flex;
  align-items: center;
  gap: 0.8rem;
  color: var(--color-brand-txt-base);
}

.muted {
  color: var(--color-neutral-txt-secondary);
}
</style>
