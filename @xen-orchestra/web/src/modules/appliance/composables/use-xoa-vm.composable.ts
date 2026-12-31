import { useXoaAppliance } from '@/modules/appliance/remote-resources/use-xoa-appliance.ts'
import { useXoVmCollection } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'

export function useXoaVm() {
  const { xoaVmId } = useXoaAppliance()

  const { useGetVmById } = useXoVmCollection()

  const xoaVm = useGetVmById(xoaVmId)

  return { xoaVm }
}
