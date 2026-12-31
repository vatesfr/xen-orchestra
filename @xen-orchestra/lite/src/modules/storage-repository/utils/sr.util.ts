import type { XenApiSr, XenApiVdi } from '@/libs/xen-api/xen-api.types.ts'

export function getSrVdis(sr: XenApiSr, getVdisByOpaqueRefs: (vdiRefs: XenApiVdi['$ref'][]) => XenApiVdi[]) {
  const allVdis = getVdisByOpaqueRefs(sr.VDIs)

  return {
    vdis: allVdis.filter(vdi => !vdi.is_a_snapshot),
    snapshots: allVdis.filter(vdi => vdi.is_a_snapshot),
  }
}
