import { useCurrentUserPrivileges } from '@/modules/user/composables/use-current-user-privileges.composable.ts'
import type { EditVmFormData } from '@/modules/vm/form/use-edit-vm-form.ts'
import { type FrontXoVm, vmFields } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import { toComputed } from '@core/utils/to-computed.util.ts'
import type { SupportedActions } from '@xen-orchestra/acl'
import { computed, type MaybeRefOrGetter } from 'vue'

export type VmEditField = keyof EditVmFormData

const VM_EDIT_ACTIONS: Record<VmEditField, SupportedActions<'vm'>> = {
  name: 'update:nameLabel',
  description: 'update:nameDescription',
  tags: 'update:tags',
}

const VM_EDIT_FIELDS: VmEditField[] = ['name', 'description', 'tags']

export function useVmEditPrivileges(rawVm: MaybeRefOrGetter<FrontXoVm | undefined>) {
  const vm = toComputed(rawVm)

  const { maybeCan } = useCurrentUserPrivileges()

  function isFieldRestricted(field: VmEditField) {
    if (vm.value === undefined) {
      return false
    }

    return !maybeCan({ resource: 'vm', action: VM_EDIT_ACTIONS[field], objects: vm.value, knownFields: vmFields })
  }

  const restrictedFields = computed(() => VM_EDIT_FIELDS.filter(field => isFieldRestricted(field)))

  const isEditVmRestricted = computed(() => restrictedFields.value.length === VM_EDIT_FIELDS.length)

  return {
    restrictedFields,
    isEditVmRestricted,
  }
}
