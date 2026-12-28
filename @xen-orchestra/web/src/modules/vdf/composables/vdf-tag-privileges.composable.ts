import { type FrontXoNetwork, networkFields } from '@/modules/network/remote-resources/use-xo-network-collection.ts'
import { useCurrentUserPrivileges } from '@/modules/user/composables/use-current-user-privileges.composable.ts'
import { type FrontXoVm, vmFields } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import { useI18n } from 'vue-i18n'

// A firewall right on the pool and update:tags on the object are both required.
export function useVdfTagPrivileges() {
  const { cannot } = useCurrentUserPrivileges()
  const { t } = useI18n()

  function isTagUpdateRestricted(object: FrontXoVm | FrontXoNetwork) {
    return object.type === 'VM'
      ? cannot({ resource: 'vm', action: 'update:tags', objects: object, knownFields: vmFields })
      : cannot({ resource: 'network', action: 'update:tags', objects: object, knownFields: networkFields })
  }

  const tagUpdateLock = (object: FrontXoVm | FrontXoNetwork) =>
    isTagUpdateRestricted(object) ? t('permission-required') : undefined

  return { isTagUpdateRestricted, tagUpdateLock }
}
