import { randomUUID } from 'node:crypto'

// A snapshot can be unfinished (e.g. a missing rule peer). Keep shape
// checks separate from the agent's publication checks. Do not copy
// arbitrary envelope keys or take author, time or revision from the client.
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value)
const strings = list => list === undefined || (Array.isArray(list) && list.every(v => typeof v === 'string'))
function validDocument(doc, global) {
  if (!object(doc) || !object(doc.groups) || !Array.isArray(doc.policies)) return false
  if (
    global &&
    (!object(doc.scope) || !(doc.scope.all === true || Array.isArray(doc.scope.pools)) || !strings(doc.scope.pools))
  )
    return false
  if (!global && doc.scope !== undefined) return false
  if (
    doc.services !== undefined &&
    (!Array.isArray(doc.services) ||
      !doc.services.every(
        s => object(s) && typeof s.name === 'string' && typeof s.group === 'string' && strings(s.macs)
      ))
  )
    return false
  const rules = list =>
    Array.isArray(list) &&
    list.every(r => object(r) && typeof r.proto === 'string' && (r.ports === undefined || Array.isArray(r.ports)))
  return (
    Object.values(doc.groups).every(g => object(g) && strings(g.tags) && strings(g.networks) && strings(g.ips)) &&
    doc.policies.every(
      p =>
        object(p) &&
        typeof p.name === 'string' &&
        typeof p.appliedTo === 'string' &&
        rules(p.ingress) &&
        (p.egress === undefined || rules(p.egress))
    )
  )
}

export function draftSnapshot(text, global, author) {
  if (typeof text !== 'string' || Buffer.byteLength(text) > 4 * 1024 * 1024) return
  let value
  try {
    value = JSON.parse(text, (key, v) => {
      if (key === '__proto__' || key === 'constructor' || key === 'prototype') throw new TypeError('reserved key')
      return v
    })
  } catch {
    return
  }
  if (
    !object(value) ||
    typeof value.baseDocId !== 'string' ||
    value.baseDocId.length > 256 ||
    !validDocument(value.document, global) ||
    !validDocument(value.baseDocument, global)
  )
    return
  const { baseDocId, baseDocument, document } = value
  return { version: randomUUID(), author, updatedAt: Date.now(), baseDocId, baseDocument, document }
}
