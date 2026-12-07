import { useXoCollectionState } from '@/shared/composables/xo-collection-state/use-xo-collection-state.ts'
import { describe, expect, it } from 'vitest'
import { computed, ref } from 'vue'

type Rec = { id: string; name: string }

function setup(initial: Rec[]) {
  const records = ref(initial)
  const idAccesses = { count: 0 }
  const tracked = computed(() =>
    records.value.map(record => ({
      name: record.name,
      get id() {
        idAccesses.count++
        return record.id
      },
    }))
  )
  const state = useXoCollectionState(tracked as any, {
    context: { isReady: ref(true), isFetching: ref(false), hasError: ref(false), lastError: ref(undefined) } as any,
    baseName: 'vm',
  }) as any
  return { records, state, idAccesses }
}

describe('useXoCollectionState', () => {
  const data = [
    { id: 'a', name: 'A' },
    { id: 'b', name: 'B' },
    { id: 'c', name: 'C' },
  ]

  it('getById, hasById and getVmsByIds return the right records', () => {
    const { state } = setup(data)
    expect(state.getVmById('b').name).toBe('B')
    expect(state.getVmById('x')).toBeUndefined()
    expect(state.getVmById(undefined)).toBeUndefined()
    expect(state.hasVmById('c')).toBe(true)
    expect(state.hasVmById('x')).toBe(false)
    expect(state.hasVmById(undefined)).toBe(false)
    expect(state.getVmsByIds(['a', 'c']).map((r: Rec) => r.id)).toEqual(['a', 'c'])
  })

  it('getByIds keeps the collection order, deduplicates and ignores unknown ids', () => {
    const { state } = setup(data)
    expect(state.getVmsByIds(['c', 'a', 'c', 'x']).map((r: Rec) => r.id)).toEqual(['a', 'c'])
    expect(state.getVmsByIds([])).toEqual([])
  })

  it('getByIds does not scan the whole collection', () => {
    const { state, idAccesses } = setup(data)
    state.getVmsByIds(['a'])
    idAccesses.count = 0
    for (let i = 0; i < 100; i++) {
      state.getVmsByIds(['c', 'b'])
    }
    expect(idAccesses.count).toBe(0)
  })

  it('reflects collection changes', () => {
    const { records, state } = setup(data)
    expect(state.hasVmById('d')).toBe(false)
    records.value = [...records.value, { id: 'd', name: 'D' }]
    expect(state.hasVmById('d')).toBe(true)
  })

  it('returns the right records while an in-place removal has not been notified yet', () => {
    const { state } = setup(data)
    const collection = state.vms.value
    state.getVmById('a')
    collection.splice(0, 1)
    expect(state.getVmById('b').name).toBe('B')
    expect(state.getVmsByIds(['c', 'b']).map((r: Rec) => r.name)).toEqual(['B', 'C'])
  })

  it('does not scan the whole collection on every lookup', () => {
    const { state, idAccesses } = setup(data)
    state.getVmById('a')
    idAccesses.count = 0
    for (let i = 0; i < 100; i++) {
      state.getVmById('c')
      state.hasVmById('c')
    }
    expect(idAccesses.count).toBe(0)
  })
})
