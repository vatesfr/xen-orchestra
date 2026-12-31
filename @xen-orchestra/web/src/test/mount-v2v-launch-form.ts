import { useV2vLaunchForm } from '@/modules/v2v/form/use-v2v-launch-form.ts'
import { mountComposableWithI18n } from '@/test/mount-composable.ts'
import { V2V_PLATFORM } from '@vates/types'

// The launch form of the review step, its bindings unwrapped as a component receives them, for a VMware source unless
// told otherwise
export function mountV2vLaunchForm(platform: V2V_PLATFORM = V2V_PLATFORM.VMWARE) {
  return mountComposableWithI18n(() => useV2vLaunchForm(platform))
}
