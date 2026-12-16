import { useXoRoleUsersAddJob } from '@/modules/role/jobs/xo-role-users-add.job.ts'
import { type FrontXoRole, useXoRoleCollection } from '@/modules/role/remote-resources/use-xo-role-collection.ts'
import { getRolesAssignableToUser } from '@/modules/role/utils/xo-role.util.ts'
import type { FrontXoUser } from '@/modules/user/remote-resources/use-xo-user-collection.ts'
import { useOverlay } from '@core/packages/overlay/use-overlay.ts'
import { toComputed } from '@core/utils/to-computed.util.ts'
import { computed, type MaybeRefOrGetter, ref } from 'vue'
import { useI18n } from 'vue-i18n'

export function useUserRolesAdd(rawUser: MaybeRefOrGetter<FrontXoUser>) {
  const user = toComputed(rawUser)

  const { t } = useI18n()

  const { roles } = useXoRoleCollection()

  const selectableRoles = computed(() => getRolesAssignableToUser(roles.value, user.value))

  const rolesToAdd = ref<FrontXoRole[]>([])

  const { run, isRunning: isAddingRoles } = useXoRoleUsersAddJob(rolesToAdd, () => [user.value])

  const canAddRoles = computed(() => selectableRoles.value.length > 0)

  const { open } = useOverlay({
    component: () => import('@/modules/role/components/drawer/SelectRolesDrawer.vue'),
    events: {
      onConfirm: (selectedRoles: FrontXoRole[]) => selectedRoles,
      onCancel: true,
    },
  })

  async function addRoles(): Promise<FrontXoRole[]> {
    const response = await open({ props: { roles: selectableRoles.value, title: t('action:add-roles') } })

    if (response.event !== 'onConfirm') {
      return []
    }

    rolesToAdd.value = response.payload

    run({ detached: true })

    return response.payload
  }

  return { addRoles, canAddRoles, isAddingRoles }
}
