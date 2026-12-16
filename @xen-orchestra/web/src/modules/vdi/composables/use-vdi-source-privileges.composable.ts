import {
  type FrontXoSr,
  useXoSrCollection,
} from '@/modules/storage-repository/remote-resources/use-xo-sr-collection.ts'
import { useCurrentUserPrivileges } from '@/modules/user/composables/use-current-user-privileges.composable.ts'
import type { VdiFormSource } from '@/modules/vdi/form/use-vdi-create-or-import-form.ts'
import { checkVdiSourcePrivilege, getVdiAttachPrivilegeRequest } from '@/modules/vdi/utils/vdi-source-privilege.util.ts'
import {
  getTargetSources,
  getTargetVm,
  isSrOfferedForTarget,
  type VdiTarget,
} from '@/modules/vdi/utils/vdi-target.util.ts'
import { toComputed } from '@core/utils/to-computed.util.ts'
import { computed, type MaybeRefOrGetter } from 'vue'

export function useVdiSourcePrivileges(rawTarget: MaybeRefOrGetter<VdiTarget>) {
  const target = toComputed(rawTarget)

  const { maybeCan, cannot } = useCurrentUserPrivileges()

  const { srs } = useXoSrCollection()

  const sources = computed(() => getTargetSources(target.value))

  const offeredSrs = computed(() => srs.value.filter(sr => isSrOfferedForTarget(sr, target.value)))

  function canUseSourceOnSr(source: VdiFormSource, sr: FrontXoSr) {
    return checkVdiSourcePrivilege(source, sr, maybeCan)
  }

  function isSourceRestricted(source: VdiFormSource) {
    if (offeredSrs.value.length === 0) {
      return false
    }

    return !offeredSrs.value.some(sr => canUseSourceOnSr(source, sr))
  }

  // Only the sources the target can take: the other ones are refused whatever the privileges
  const restrictedSources = computed(() => sources.value.filter(source => isSourceRestricted(source)))

  const isAttachRestricted = computed(() => {
    const vm = getTargetVm(target.value)

    if (vm === undefined) {
      return false
    }

    return cannot(getVdiAttachPrivilegeRequest(vm.id))
  })

  const isCreateOrImportRestricted = computed(
    () => isAttachRestricted.value || restrictedSources.value.length === sources.value.length
  )

  return {
    sources,
    canUseSourceOnSr,
    restrictedSources,
    isCreateOrImportRestricted,
  }
}
