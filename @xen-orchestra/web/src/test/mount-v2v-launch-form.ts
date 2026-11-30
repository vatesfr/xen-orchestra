import { useV2vLaunchForm } from '@/modules/v2v/form/use-v2v-launch-form.ts'
import { mountFilledFormComposable } from '@/test/mount-composable.ts'

// The launch form of the review step, filled with `formData`, its bindings unwrapped as a component receives them
export function mountV2vLaunchForm(formData: Partial<ReturnType<typeof useV2vLaunchForm>['formData']> = {}) {
  return mountFilledFormComposable(useV2vLaunchForm, formData)
}
