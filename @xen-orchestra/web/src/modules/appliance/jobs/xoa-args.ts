import type { FrontXoVm } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import { defineJobArg } from '@core/packages/job'

export const xoaVmArg = defineJobArg({
  identify: (vm: FrontXoVm | undefined) => vm?.id,
  toArray: false,
})
