import {
  type FrontXoSr,
  useXoSrCollection,
} from '@/modules/storage-repository/remote-resources/use-xo-sr-collection.ts'
import { useCurrentUserPrivileges } from '@/modules/user/composables/use-current-user-privileges.composable.ts'
import type { VdiFormSource } from '@/modules/vdi/form/use-vdi-create-or-import-form.ts'
import {
  getEmptyVdiPrivilegeRequest,
  getVdiAttachPrivilegeRequest,
  getVdiFileImportPrivilegeRequest,
  getVdiUrlImportPrivilegeRequest,
} from '@/modules/vdi/utils/vdi-source-privilege.util.ts'
import {
  getTargetSources,
  getTargetVm,
  isSrOfferedForTarget,
  type VdiTarget,
} from '@/modules/vdi/utils/vdi-target.util.ts'
import { VDI_SOURCE } from '@/shared/constants.ts'
import { toComputed } from '@core/utils/to-computed.util.ts'
import { computed, type MaybeRefOrGetter } from 'vue'

export function useVdiSourcePrivileges(rawTarget: MaybeRefOrGetter<VdiTarget>) {
  const target = toComputed(rawTarget)

  const { maybeCan, cannot } = useCurrentUserPrivileges()

  const { srs } = useXoSrCollection()

  const sources = computed(() => getTargetSources(target.value))

  const offeredSrs = computed(() => srs.value.filter(sr => isSrOfferedForTarget(sr, target.value)))

  const sourcePrivilegeChecks: Record<VdiFormSource, (sr: FrontXoSr) => boolean> = {
    [VDI_SOURCE.EMPTY]: sr => maybeCan(getEmptyVdiPrivilegeRequest(sr.id)),
    [VDI_SOURCE.FILE]: sr => maybeCan(getVdiFileImportPrivilegeRequest(sr)),
    [VDI_SOURCE.URL]: sr => maybeCan(getVdiUrlImportPrivilegeRequest(sr)),
  }

  function canUseSourceOnSr(source: VdiFormSource, sr: FrontXoSr) {
    return sourcePrivilegeChecks[source](sr)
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
    canUseSourceOnSr,
    restrictedSources,
    isCreateOrImportRestricted,
  }
}
