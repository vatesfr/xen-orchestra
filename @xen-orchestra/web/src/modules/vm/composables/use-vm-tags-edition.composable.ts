import { useCurrentUserPrivileges } from '@/modules/user/composables/use-current-user-privileges.composable.ts'
import { useVmSpecialTagModal } from '@/modules/vm/composables/use-vm-special-tag-modal.composable.ts'
import { useXoVmEditTagsJob } from '@/modules/vm/jobs/xo-vm-edit-tags.job.ts'
import { type FrontXoVm, vmFields } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import type { TagSelectChanges } from '@core/components/tag-select/VtsTagSelect.vue'
import { computed, type MaybeRefOrGetter, ref, toValue } from 'vue'

export function useVmTagsEdition(vm: MaybeRefOrGetter<FrontXoVm>) {
  const changes = ref<TagSelectChanges>()

  const { run, isRunning: isSaving } = useXoVmEditTagsJob(vm, changes)

  const { confirmTagChanges, showTagErrors } = useVmSpecialTagModal()

  const { cannot } = useCurrentUserPrivileges()

  const isTagsEditionRestricted = computed(() =>
    cannot({ resource: 'vm', action: 'update:tags', objects: toValue(vm), knownFields: vmFields })
  )

  function saveTags(newChanges: TagSelectChanges) {
    const id = toValue(vm).id

    void confirmTagChanges(newChanges).then(confirmed => {
      if (!confirmed || toValue(vm).id !== id) {
        return
      }

      changes.value = newChanges
      run({ detached: true, onSuccess: results => showTagErrors(newChanges, results) })
    })
  }

  return { saveTags, isSaving, isTagsEditionRestricted }
}
