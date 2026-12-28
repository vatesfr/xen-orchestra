import { vdfTagArg, vdfTagPresentArg, vdfVmsArg } from '@/modules/vdf/jobs/vdf-args.ts'
import { useVdfTagJob } from '@/modules/vdf/jobs/vdf-tag.ts'
import { defineJob } from '@core/packages/job'

// Group membership and quarantine are VM tags: unlike policy edits, they
// take effect at once (agents follow XAPI events), there is no draft.
export const useVdfVmTagJob = defineJob('vdf.vm-tag', [vdfVmsArg, vdfTagArg, vdfTagPresentArg], useVdfTagJob)
