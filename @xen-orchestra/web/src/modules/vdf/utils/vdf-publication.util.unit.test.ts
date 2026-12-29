import { publicationProgress } from '@/modules/vdf/utils/vdf-publication.util.ts'
import { describe, expect, it } from 'vitest'

const confirmed = {
  host: { name_label: 'one' },
  state: 'up-to-date',
  status: { desiredRevision: 'a', appliedRevision: 'a' },
} as const

describe('pool publication progress', () => {
  it('ignores a halted host and waits for a new receipt even when the document is unchanged', () => {
    const old = {
      ...confirmed,
      host: { name_label: 'two' },
      status: { desiredRevision: 'a', appliedRevision: 'previous' },
    }
    const hosts = [confirmed, old, { ...confirmed, state: 'disabled' as const }]
    expect(publicationProgress(hosts, 'a', true, false)).toMatchObject({
      done: false,
      incomplete: false,
      total: 2,
      enforcing: 1,
    })
    expect(publicationProgress(hosts, 'a', true, true)).toMatchObject({
      done: false,
      incomplete: true,
      failed: ['two'],
    })
    expect(publicationProgress([confirmed], 'a', true, true)).toMatchObject({ done: true, incomplete: false })
  })
  it('never counts a failed or stale host even with matching IDs', () => {
    for (const state of ['error', 'stale', 'rejected'] as const) {
      expect(publicationProgress([{ ...confirmed, state }], 'a', true, false)).toMatchObject({
        enforcing: 0,
        incomplete: true,
        failed: ['one'],
      })
    }
  })
  it('does not count missing, applying, or superseded receipts', () => {
    for (const status of [
      undefined,
      {},
      { ...confirmed.status, applying: 'b' },
      { ...confirmed.status, desiredRevision: 'b' },
    ]) {
      expect(publicationProgress([{ ...confirmed, status }], 'a', true, false).done).toBe(false)
    }
  })
  it('never declares success before loading or on an empty pool', () => {
    expect(publicationProgress([confirmed], 'a', false, false).done).toBe(false)
    expect(publicationProgress([], 'a', true, true)).toMatchObject({ done: false, incomplete: true })
  })
  it('labels legacy document convergence and waits if a host is applying', () => {
    const old = { ...confirmed, status: {} }
    expect(publicationProgress([old], undefined, true, false)).toMatchObject({ done: true, legacy: true })
    expect(publicationProgress([{ ...old, status: { applying: 'b' } }], undefined, true, false).done).toBe(false)
  })
})
