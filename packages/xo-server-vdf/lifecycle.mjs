import { isDeepStrictEqual } from 'node:util'

import { OWNER_KEY, poolOwner } from './global.mjs'

// A separate pool key so the exclusion survives an XO restart, "all
// pools", another global publish and even the loss of this XO's store.
// Keep the document itself in XO's history, out of XAPI's request limit.
export const DISABLED_KEY = 'vdf:disabled'

export const hasPolicyKeys = config => Object.keys(config).some(key => key.startsWith('vdf:policy'))

export const readConfig = xapi => xapi.call('pool.get_other_config', xapi.pool.$ref)

const lifecycleKeys = config =>
  Object.fromEntries(
    Object.entries(config).filter(([key]) => key.startsWith('vdf:policy') || key === OWNER_KEY || key === DISABLED_KEY)
  )

export const conflict = error => ({ ok: false, conflict: true, error })

export function assertUnchanged(before, current) {
  if (!isDeepStrictEqual(lifecycleKeys(before), lifecycleKeys(current))) {
    throw Object.assign(new Error('The pool policy, owner or disabled state changed. Reload the pool.'), {
      conflict: true,
    })
  }
}

// No compare-and-set on pool.other_config. Read directly immediately before
// the single write, carrying forward even unrelated keys changed since the
// admin opened the page. Never replay a stale snapshot to roll it back.
export async function unpublish(xapi, before, marker) {
  const current = await readConfig(xapi)
  assertUnchanged(before, current)
  const next = Object.fromEntries(Object.entries(current).filter(([key]) => !key.startsWith('vdf:policy')))
  next[DISABLED_KEY] = marker
  await xapi.call('pool.set_other_config', xapi.pool.$ref, next)
  assertUnchanged(next, await readConfig(xapi))
}

export function markerId(config) {
  try {
    const id = JSON.parse(config[DISABLED_KEY]).id
    if (typeof id === 'string') {
      return id
    }
  } catch {}
}

// Never accept a document from the caller or from the pool marker. The
// id must name the exact snapshot in this pool's history.
export function disabledStatus(config, entries, instanceId, docId) {
  const id = markerId(config)
  const entry = id && entries.findLast(entry => entry.disable?.id === id)
  const disabled = entry?.disable ?? { id: id ?? '', docId: '', disabledAt: '', disabledBy: null }
  let error
  if (entry?.document == null) {
    error = 'The saved policy is missing from this pool’s history. Recover the XO backup first.'
  } else if (config[OWNER_KEY] !== undefined && poolOwner(config)?.id !== instanceId) {
    error = 'The global owner changed. Resolve ownership first.'
  } else if (hasPolicyKeys(config) && entry.restoring !== docId) {
    error =
      'Policy keys are present while the pool is excluded. Reload and check for an interrupted restore or an outside publish.'
  }
  return { ...disabled, canRestore: error === undefined, error }
}
