import { useBackupJobReviewChanges } from '@/modules/backup-job/composables/use-backup-job-review-changes.composable.ts'
import { mountComposable } from '@/test/mount-composable.ts'
import { reactive } from 'vue'

type FormData = {
  name: string
  tags: string[]
  scopeType: 'all' | 'manual' | 'smart'
  ids: string[]
}

const SAVED: FormData = {
  name: 'Daily backup',
  tags: ['prod'],
  scopeType: 'manual',
  ids: ['a', 'b', 'c'],
}

function mountReviewChanges(saved: FormData | undefined) {
  const formData = reactive<FormData>({ ...SAVED, tags: [...SAVED.tags], ids: [...SAVED.ids] })

  const result = mountComposable(() => useBackupJobReviewChanges(formData, saved)).wrapper.vm

  return { result, formData }
}

describe('overridden', () => {
  it('marks no field when nothing changed', () => {
    const { result } = mountReviewChanges(SAVED)

    expect(result.overridden).toEqual({ name: false, tags: false, scopeType: false, ids: false })
  })

  it('marks only the changed field', () => {
    const { result, formData } = mountReviewChanges(SAVED)

    formData.name = 'Weekly backup'

    expect(result.overridden).toEqual({ name: true, tags: false, scopeType: false, ids: false })
  })

  it('compares the arrays by value', () => {
    const { result, formData } = mountReviewChanges(SAVED)

    formData.tags = ['prod']

    expect(result.overridden.tags).toBe(false)

    formData.tags.push('test')

    expect(result.overridden.tags).toBe(true)
  })

  it('marks no field without a saved job', () => {
    const { result, formData } = mountReviewChanges(undefined)

    formData.name = 'Weekly backup'

    expect(result.overridden.name).toBe(false)
  })
})

describe('getSelectionChanges', () => {
  it('lists the added ids and counts the deleted ones', () => {
    const { result, formData } = mountReviewChanges(SAVED)

    formData.ids = ['b', 'd', 'e']

    expect(result.getSelectionChanges('scopeType', 'ids')).toEqual({ addedIds: ['d', 'e'], deletedCount: 2 })
  })

  it('has no change when the selection is the same', () => {
    const { result } = mountReviewChanges(SAVED)

    expect(result.getSelectionChanges('scopeType', 'ids')).toEqual({ addedIds: [], deletedCount: 0 })
  })

  it('has no changes when the selection is no longer manual', () => {
    const { result, formData } = mountReviewChanges(SAVED)

    formData.scopeType = 'smart'

    expect(result.getSelectionChanges('scopeType', 'ids')).toBeUndefined()
  })

  it('has no changes when the saved selection was not manual', () => {
    const { result } = mountReviewChanges({ ...SAVED, scopeType: 'all', ids: [] })

    expect(result.getSelectionChanges('scopeType', 'ids')).toBeUndefined()
  })

  it('has no changes without a saved job', () => {
    const { result } = mountReviewChanges(undefined)

    expect(result.getSelectionChanges('scopeType', 'ids')).toBeUndefined()
  })
})
