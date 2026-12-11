import { useCurrentUserPrivileges } from '@/modules/user/composables/use-current-user-privileges.composable.ts'
import { useXoVmEditTagsJob } from '@/modules/vm/jobs/xo-vm-edit-tags.job.ts'
import { type FrontXoVm, vmFields } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import type { TagSelectChanges } from '@core/components/tag-select/VtsTagSelect.vue'
import { computed, type MaybeRefOrGetter, ref, toValue } from 'vue'

export function useVmTagsEdition(vm: MaybeRefOrGetter<FrontXoVm>) {
  const changes = ref<TagSelectChanges>()

  const { run, isRunning: isSaving } = useXoVmEditTagsJob(vm, changes)

  const { maybeCan } = useCurrentUserPrivileges()

  const isTagsEditionRestricted = computed(
    () => !maybeCan({ resource: 'vm', action: 'update:tags', objects: toValue(vm), knownFields: vmFields })
  )

  function saveTags(newChanges: TagSelectChanges) {
    changes.value = newChanges

    run({ detached: true })
  }

  return { saveTags, isSaving, isTagsEditionRestricted }
}
