import { vdfNetworksArg, vdfTagArg, vdfTagPresentArg } from '@/modules/vdf/jobs/vdf-args.ts'
import { useVdfTagJob } from '@/modules/vdf/jobs/vdf-tag.ts'
import { defineJob } from '@core/packages/job'

// A group's networks and vdf:unprotected are network tags (vdf#36): like
// VM tags, they take effect at once, there is no draft.
export const useVdfNetworkTagJob = defineJob(
  'vdf.network-tag',
  [vdfNetworksArg, vdfTagArg, vdfTagPresentArg],
  useVdfTagJob
)
