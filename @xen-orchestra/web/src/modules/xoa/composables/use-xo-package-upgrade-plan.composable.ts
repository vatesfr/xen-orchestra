import { fetchPost } from '@/shared/utils/fetch.util.ts'
import type { PackageUpgradePlan } from '@vates/types'
import { watchDebounced } from '@vueuse/core'
import { type MaybeRefOrGetter, ref, shallowRef, toValue } from 'vue'

// the selection changes checkbox by checkbox: wait for the user to settle before calling apt
const PLAN_DEBOUNCE_MS = 400

/**
 * What the upgrade of `packageNames` (all upgradable packages when undefined) would do, from the package-manager
 * plugin, planned again whenever the packages change
 *
 * Nothing is planned while `enabled` is false: the plan is then undefined.
 */
export function useXoPackageUpgradePlan(
  packageNames: MaybeRefOrGetter<string[] | undefined>,
  enabled: MaybeRefOrGetter<boolean>
) {
  const plan = shallowRef<PackageUpgradePlan | undefined>()
  const isPlanning = ref(false)
  const planError = shallowRef<Error | undefined>()

  // only the last request started may set the plan
  let lastRequestId = 0

  async function refreshPlan() {
    const requestId = ++lastRequestId
    plan.value = undefined
    planError.value = undefined

    if (!toValue(enabled)) {
      isPlanning.value = false
      return
    }

    isPlanning.value = true
    try {
      const receivedPlan = await fetchPost<PackageUpgradePlan>('plugins/package-manager/updates/actions/plan', {
        packages: toValue(packageNames),
      })
      if (requestId === lastRequestId) {
        plan.value = receivedPlan
      }
    } catch (error) {
      if (requestId === lastRequestId) {
        planError.value = error instanceof Error ? error : new Error(String(error))
      }
    } finally {
      if (requestId === lastRequestId) {
        isPlanning.value = false
      }
    }
  }

  watchDebounced(() => [toValue(packageNames), toValue(enabled)], refreshPlan, {
    debounce: PLAN_DEBOUNCE_MS,
    deep: true,
    immediate: true,
  })

  return { plan, isPlanning, planError, refreshPlan }
}
