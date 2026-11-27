import { createMockCollection } from '@/test/find-by-id.ts'
import { defineMockState, defineSharedMock, type MockState } from '@/test/shared-mocks.ts'
import { mockModule } from '@/test/spy-on-module.ts'
import { lowerFirst } from 'lodash-es'
import type { MaybeRefOrGetter, Ref } from 'vue'

// The options a remote-resource collection composable is called with
type CollectionCallOptions = { isEnabled?: MaybeRefOrGetter<boolean> } | undefined

// The `isEnabled` option each mocked collection was last called with, by the singular of its records (`pool`, `vm`…)
export const collectionIsEnabledMock = defineSharedMock({
  values: {} as Record<string, MaybeRefOrGetter<boolean> | undefined>,
  reset() {
    this.values = {}
  },
})

type CollectionMockOptions<TValues extends object, TRecord extends { id: string }> = {
  // The names `createMockCollection` gives the collection: its records are the `<plural>` value of the state, and
  // its `are<Plural>Ready` value, if any, tells whether they are ready
  singular: string
  plural: string
  // The records the collection answers from, when not those of the state as they are (sorted, for example)
  records?: (state: MockState<TValues>) => Readonly<Ref<TRecord[]>>
  // What the collection adds to those of `createMockCollection`, given the records it answers from
  extra?: (state: MockState<TValues>, records: Readonly<Ref<TRecord[]>>) => object
}

/**
 * The composable of a mocked remote-resource collection answering from `state` (a `defineMockState`): the
 * `createMockCollection` of its `<plural>` records and `are<Plural>Ready` flag, and what `extra` adds. It records the
 * `isEnabled` option it is called with in `collectionIsEnabledMock`.
 */
export function createCollectionMock<TValues extends object, TRecord extends { id: string } = { id: string }>(
  state: MockState<TValues>,
  { singular, plural, records, extra }: CollectionMockOptions<TValues, TRecord>
) {
  const stateRefs = state as unknown as Record<string, Ref | undefined>

  return (options?: CollectionCallOptions) => {
    collectionIsEnabledMock.values[lowerFirst(singular)] = options?.isEnabled

    const collectionRecords = records?.(state) ?? (stateRefs[lowerFirst(plural)] as Ref<TRecord[]>)

    return {
      ...createMockCollection(singular, plural, collectionRecords, stateRefs[`are${plural}Ready`]),
      ...extra?.(state, collectionRecords),
    }
  }
}

/**
 * A shared mock of a remote-resource collection module, whose `name` export returns the collection
 * (`createCollectionMock`): `state` holds the values a test sets (`defineMockState`, so reset before each test), and
 * `mock()` replaces the module in every test of the file (call it at the top level of the test file).
 */
export function defineCollectionMock<TModule, TValues extends object, TRecord extends { id: string } = { id: string }>(
  module: () => Promise<TModule>,
  name: keyof TModule & string,
  { state: getInitialValues, ...options }: CollectionMockOptions<TValues, TRecord> & { state: () => TValues }
) {
  const state = defineMockState(getInitialValues)
  const useCollection = createCollectionMock(state, options)

  return {
    state,
    mock() {
      mockModule(module(), () => ({ [name]: useCollection }) as Partial<TModule>)
    },
  }
}
