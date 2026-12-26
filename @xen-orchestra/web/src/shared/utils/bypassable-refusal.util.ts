/**
 * The refusals of the API which an operator can confirm, by the `property` of their `incorrect state` error, with the
 * parameter of the action which goes ahead anyway
 */
const BYPASS_PARAM_BY_PROPERTY = {
  twinstorStorageState: 'bypassTwinstorCheck',
} as const

export type BypassParam = (typeof BYPASS_PARAM_BY_PROPERTY)[keyof typeof BYPASS_PARAM_BY_PROPERTY]

export type BypassableRefusal = { bypassParam: BypassParam; reason: string }

/** Resolves with the refusal of an action an operator can confirm instead of rejecting, undefined on success */
export async function catchBypassableRefusal(action: Promise<unknown>): Promise<BypassableRefusal | undefined> {
  try {
    await action
  } catch (error) {
    const { property, actual } = ((error as Error).cause as { data?: Record<string, unknown> } | undefined)?.data ?? {}

    if (
      typeof property === 'string' &&
      Object.hasOwn(BYPASS_PARAM_BY_PROPERTY, property) &&
      typeof actual === 'string'
    ) {
      return {
        bypassParam: BYPASS_PARAM_BY_PROPERTY[property as keyof typeof BYPASS_PARAM_BY_PROPERTY],
        reason: actual,
      }
    }

    throw error
  }
}
