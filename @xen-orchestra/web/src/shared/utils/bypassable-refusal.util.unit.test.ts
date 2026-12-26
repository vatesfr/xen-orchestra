import { catchBypassableRefusal } from '@/shared/utils/bypassable-refusal.util.ts'
import { describe, expect, it } from 'vitest'

// a failed action task, as `monitorTask` rejects with it
const taskFailure = (data: unknown) => new Error('incorrect state', { cause: { code: 25, data } })

describe('catchBypassableRefusal', () => {
  it('resolves with the reason and the parameter which bypasses a known refusal', async () => {
    await expect(
      catchBypassableRefusal(
        Promise.reject(taskFailure({ property: 'twinstorStorageState', actual: 'mirror is syncing' }))
      )
    ).resolves.toEqual({ bypassParam: 'bypassTwinstorCheck', reason: 'mirror is syncing' })
  })

  it('resolves with undefined on success', async () => {
    await expect(catchBypassableRefusal(Promise.resolve())).resolves.toBeUndefined()
  })

  it.each([
    ['another refusal', taskFailure({ property: 'rebootRequired', actual: 'host' })],
    ['an error without details', new Error('failed')],
  ])('rejects with %s', async (_, error) => {
    await expect(catchBypassableRefusal(Promise.reject(error))).rejects.toBe(error)
  })
})
