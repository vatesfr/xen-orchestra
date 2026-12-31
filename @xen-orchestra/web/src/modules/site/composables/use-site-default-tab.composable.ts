import { useCurrentUserPrivileges } from '@/modules/user/composables/use-current-user-privileges.composable.ts'
import { computed } from 'vue'

export function useSiteDefaultTab() {
  const { isAdmin } = useCurrentUserPrivileges()

  return computed(() => (isAdmin.value ? 'dashboard' : 'vms'))
}
