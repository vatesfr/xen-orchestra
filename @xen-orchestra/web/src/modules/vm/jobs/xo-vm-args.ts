import type { FrontXoHost } from '@/modules/host/remote-resources/use-xo-host-collection.ts'
import type { EditVmPayload } from '@/modules/vm/jobs/xo-vm-edit.job.ts'
import type { FrontXoVm } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import type { TagSelectChanges } from '@core/components/tag-select/VtsTagSelect.vue'
import { defineJobArg } from '@core/packages/job'

export const xoVmsArg = defineJobArg({
  identify: (vm: FrontXoVm) => vm.id,
  toArray: true,
})

export const xoVmArg = defineJobArg({
  identify: (vm: FrontXoVm) => vm.id,
  toArray: false,
})

export const xoVmHostArg = defineJobArg({
  identify: (host: FrontXoHost | undefined) => host?.id,
  toArray: false,
})

export const xoVmTagChangesArg = defineJobArg<TagSelectChanges>({
  identify: false,
  toArray: false,
})

export const xoVmEditPayloadArg = defineJobArg<EditVmPayload>({
  identify: false,
  toArray: false,
})
