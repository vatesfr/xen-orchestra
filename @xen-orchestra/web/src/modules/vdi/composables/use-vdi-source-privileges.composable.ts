import {
  type FrontXoSr,
  srFields,
  useXoSrCollection,
} from '@/modules/storage-repository/remote-resources/use-xo-sr-collection.ts'
import { isWritableSrOfPool } from '@/modules/storage-repository/utils/xo-sr.util.ts'
import { useCurrentUserPrivileges } from '@/modules/user/composables/use-current-user-privileges.composable.ts'
import type { VdiFormSource } from '@/modules/vdi/form/use-vdi-create-or-import-form.ts'
import { getTargetPoolId, getTargetVm, type VdiTarget } from '@/modules/vdi/utils/vdi-target.util.ts'
import { VDI_SOURCE } from '@/shared/constants.ts'
import { toComputed } from '@core/utils/to-computed.util.ts'
import { computed, type MaybeRefOrGetter } from 'vue'

export const VDI_FORM_SOURCES: VdiFormSource[] = [VDI_SOURCE.EMPTY, VDI_SOURCE.FILE]

export function useVdiSourcePrivileges(rawTarget: MaybeRefOrGetter<VdiTarget>) {
  const target = toComputed(rawTarget)

  const { maybeCan, cannot } = useCurrentUserPrivileges()

  const { srs } = useXoSrCollection()

  const writableSrs = computed(() => {
    const poolId = getTargetPoolId(target.value)

    return srs.value.filter(sr => isWritableSrOfPool(sr, poolId))
  })

  function canUseSourceOnSr(source: VdiFormSource, sr: FrontXoSr) {
    if (source === VDI_SOURCE.FILE) {
      return maybeCan({ resource: 'sr', action: 'import:vdi:upload', objects: sr, knownFields: srFields })
    }

    return maybeCan({ resource: 'vdi', action: 'create', objects: { srId: sr.id }, knownFields: ['srId'] })
  }

  function isSourceRestricted(source: VdiFormSource) {
    if (writableSrs.value.length === 0) {
      return false
    }

    return !writableSrs.value.some(sr => canUseSourceOnSr(source, sr))
  }

  const restrictedSources = computed(() => VDI_FORM_SOURCES.filter(source => isSourceRestricted(source)))

  const isAttachRestricted = computed(() => {
    const vm = getTargetVm(target.value)

    if (vm === undefined) {
      return false
    }

    return cannot({ resource: 'vbd', action: 'create', objects: { VM: vm.id }, knownFields: ['VM'] })
  })

  const isCreateOrImportRestricted = computed(
    () => isAttachRestricted.value || restrictedSources.value.length === VDI_FORM_SOURCES.length
  )

  return {
    canUseSourceOnSr,
    restrictedSources,
    isCreateOrImportRestricted,
  }
}
