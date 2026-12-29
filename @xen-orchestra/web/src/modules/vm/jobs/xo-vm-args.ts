import type { FrontXoHost } from '@/modules/host/remote-resources/use-xo-host-collection.ts'
import type { FrontXoVm } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import type { TagSelectChanges } from '@core/components/tag-select/VtsTagSelect.vue'
import { defineJobArg } from '@core/packages/job'

export const xoVmsArg = defineJobArg({
  identify: (vm: FrontXoVm) => vm.id,
  toArray: true,
})

export const xoVmArg = defineJobArg<FrontXoVm>({
  identify: (vm?: FrontXoVm) => vm?.id,
  toArray: false,
})

export const xoOptionalVmArg = defineJobArg({
  identify: (vm: FrontXoVm | undefined) => vm?.id,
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
